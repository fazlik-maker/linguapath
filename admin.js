
const express = require("express");
const pool = require("../db");

const router = express.Router();

// Administrator protection
router.use(async (req, res, next) => {
    res.set("Cache-Control", "no-store");

    if (!req.session?.userId) {
        return res.status(401).json({
            success: false,
            message: "Please log in."
        });
    }

    try {
        const result = await pool.query(
            "SELECT role FROM users WHERE id = $1",
            [req.session.userId]
        );

        if (result.rows[0]?.role !== "admin") {
            return res.status(403).json({
                success: false,
                message: "Access denied."
            });
        }

        next();

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Server error."
        });
    }
});

// Main analytics

router.get("/overview", async (req, res) => {
    try {
        const periods = {
            "1": 1,
            "7": 7,
            "30": 30,
            "90": 90,
            "all": null
        };

        const period = String(req.query.period || "all");

        if (!Object.prototype.hasOwnProperty.call(periods, period)) {
            return res.status(400).json({
                success: false,
                message: "Invalid date range."
            });
        }

        const days = periods[period];

        const dateFilter = `
            (
                $1::integer IS NULL
                OR created_at >= (
                    (
                        DATE_TRUNC(
                            'day',
                            NOW() AT TIME ZONE 'Asia/Tashkent'
                        )
                        - ($1::integer - 1) * INTERVAL '1 day'
                    ) AT TIME ZONE 'Asia/Tashkent'
                )
            )
        `;

        const stats = await pool.query(`
            SELECT
                (
                    SELECT COUNT(DISTINCT visitor_id)
                    FROM analytics_events
                    WHERE event_type = 'page_view'
                    AND ${dateFilter}
                ) AS unique_visitors,

                (
                    SELECT COUNT(*)
                    FROM analytics_events
                    WHERE event_type = 'page_view'
                    AND ${dateFilter}
                ) AS page_views,

                (
                    SELECT COUNT(*)
                    FROM users
                    WHERE ${dateFilter}
                ) AS registered_users,

                (
                    SELECT COUNT(*)
                    FROM test_attempts
                    WHERE (
                        $1::integer IS NULL
                        OR completed_at >= (
                            (
                                DATE_TRUNC(
                                    'day',
                                    NOW() AT TIME ZONE 'Asia/Tashkent'
                                )
                                - ($1::integer - 1) * INTERVAL '1 day'
                            ) AT TIME ZONE 'Asia/Tashkent'
                        )
                    )
                ) AS completed_tests
        `, [days]);

        const dailyTraffic = await pool.query(`
            SELECT
                TO_CHAR(
                    created_at AT TIME ZONE 'Asia/Tashkent',
                    'YYYY-MM-DD'
                ) AS date,

                COUNT(*) AS page_views,
                COUNT(DISTINCT visitor_id) AS visitors

            FROM analytics_events

            WHERE event_type = 'page_view'
            AND ${dateFilter}

            GROUP BY 1
            ORDER BY 1
        `, [days === null ? 30 : days]);

        const popularPages = await pool.query(`
            SELECT
                CASE
                    WHEN page = '/index.html' THEN '/'
                    ELSE page
                END AS page,

                COUNT(*) AS views

            FROM analytics_events

            WHERE event_type = 'page_view'
            AND ${dateFilter}

            GROUP BY 1
            ORDER BY views DESC
            LIMIT 15
        `, [days]);

        const devices = await pool.query(`
            SELECT
                COALESCE(device_type, 'unknown') AS device,
                COUNT(*) AS views

            FROM analytics_events

            WHERE event_type = 'page_view'
            AND ${dateFilter}

            GROUP BY 1
            ORDER BY views DESC
        `, [days]);

        const sources = await pool.query(`
            SELECT
                COALESCE(
                    NULLIF(referrer, ''),
                    'Direct'
                ) AS source,

                COUNT(*) AS views

            FROM analytics_events

            WHERE event_type = 'page_view'
            AND ${dateFilter}

            GROUP BY 1
            ORDER BY views DESC
            LIMIT 15
        `, [days]);

        res.json({
            success: true,
            period: period,
            stats: stats.rows[0],
            dailyTraffic: dailyTraffic.rows,
            popularPages: popularPages.rows,
            devices: devices.rows,
            sources: sources.rows
        });

    } catch (error) {
        console.error(
            "Admin overview error:",
            error.message
        );

        res.status(500).json({
            success: false,
            message: "Unable to load analytics."
        });
    }
});

router.get("/users", async (req, res) => {
    try {
        const search = String(
            req.query.search || ""
        ).trim().slice(0, 100);

        const result = await pool.query(`
            SELECT
                u.id,
                u.full_name,
                u.email,
                u.role,
                u.created_at,
                u.last_login,

                (
                    SELECT COUNT(*)
                    FROM test_attempts t
                    WHERE t.user_id = u.id
                ) AS completed_tests

            FROM users u

            WHERE
                u.full_name ILIKE $1
                OR u.email ILIKE $1

            ORDER BY u.created_at DESC

            LIMIT 100
        `, ["%" + search + "%"]);

        res.json({
            success: true,
            users: result.rows
        });

    } catch (error) {
        console.error("Users error:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to load users."
        });
    }
});

// IELTS Test Analytics

router.get("/test-analytics", async (req, res) => {
    try {
        const overview = await pool.query(`
            SELECT
                COUNT(*) AS total_attempts,

                COUNT(DISTINCT user_id) AS unique_students,

                COALESCE(
                    ROUND(
                        AVG(
                            correct_answers::numeric /
                            total_questions * 100
                        ), 1
                    ), 0
                ) AS average_accuracy

            FROM test_attempts
        `);

        const sections = await pool.query(`
            SELECT
                section,

                COUNT(*) AS attempts,

                ROUND(
                    AVG(
                        correct_answers::numeric /
                        total_questions * 100
                    ), 1
                ) AS average_accuracy

            FROM test_attempts

            GROUP BY section
            ORDER BY section
        `);

        const questions = await pool.query(`
            SELECT
                t.test_id,
                t.section,
                a.question_id,
                a.question_text,

                COUNT(*) AS total_answers,

                COUNT(*) FILTER (
                    WHERE a.is_correct = true
                ) AS correct_answers,

                COUNT(*) FILTER (
                    WHERE a.is_correct = false
                    AND a.selected_answer IS NOT NULL
                ) AS incorrect_answers,

                COUNT(*) FILTER (
                    WHERE a.selected_answer IS NULL
                ) AS skipped_answers,

                ROUND(
                    100.0 * COUNT(*) FILTER (
                        WHERE a.is_correct = true
                    ) / COUNT(*), 1
                ) AS accuracy

            FROM test_answers a

            JOIN test_attempts t
                ON t.id = a.attempt_id

            GROUP BY
                t.test_id,
                t.section,
                a.question_id,
                a.question_text

            ORDER BY accuracy ASC, total_answers DESC

            LIMIT 100
        `);

        res.json({
            success: true,
            overview: overview.rows[0],
            sections: sections.rows,
            questions: questions.rows
        });

    } catch (error) {
        console.error(
            "Test analytics error:",
            error.message
        );

        res.status(500).json({
            success: false,
            message: "Unable to load test analytics."
        });
    }
});

// Conversion Analytics

router.get("/conversions", async (req, res) => {
    try {
        const periods = {
            "1": 1,
            "7": 7,
            "30": 30,
            "90": 90,
            "all": null
        };

        const period = String(req.query.period || "30");

        if (!Object.prototype.hasOwnProperty.call(periods, period)) {
            return res.status(400).json({
                success: false,
                message: "Invalid date range."
            });
        }

        const days = periods[period];

        const result = await pool.query(`
            SELECT

                COUNT(DISTINCT visitor_id) FILTER (
                    WHERE event_type = 'page_view'
                ) AS visitors,

                COUNT(DISTINCT visitor_id) FILTER (
                    WHERE event_type = 'test_started'
                ) AS test_started,

                COUNT(DISTINCT visitor_id) FILTER (
                    WHERE event_type = 'test_completed'
                ) AS test_completed,

                COUNT(DISTINCT visitor_id) FILTER (
                    WHERE event_type = 'registration_clicked'
                ) AS registration_clicked,

                COUNT(DISTINCT visitor_id) FILTER (
                    WHERE event_type = 'lesson_started'
                ) AS lesson_started,

                COUNT(DISTINCT visitor_id) FILTER (
                    WHERE event_type = 'lesson_completed'
                ) AS lesson_completed

            FROM analytics_events

            WHERE (
                $1::integer IS NULL
                OR created_at >= (
                    (
                        DATE_TRUNC(
                            'day',
                            NOW() AT TIME ZONE 'Asia/Tashkent'
                        )
                        - ($1::integer - 1) * INTERVAL '1 day'
                    ) AT TIME ZONE 'Asia/Tashkent'
                )
            )

        `, [days]);

        const registrations = await pool.query(`
            SELECT COUNT(*) AS registered_accounts

            FROM users

            WHERE (
                $1::integer IS NULL
                OR created_at >= (
                    (
                        DATE_TRUNC(
                            'day',
                            NOW() AT TIME ZONE 'Asia/Tashkent'
                        )
                        - ($1::integer - 1) * INTERVAL '1 day'
                    ) AT TIME ZONE 'Asia/Tashkent'
                )
            )
        `, [days]);

        res.json({
            success: true,
            period: period,
            conversions: result.rows[0],
            registered_accounts:
                registrations.rows[0].registered_accounts
        });

    } catch (error) {
        console.error(
            "Conversion analytics error:",
            error.message
        );

        res.status(500).json({
            success: false,
            message: "Unable to load conversions."
        });
    }
});

// Sequential Conversion Funnels

router.get("/funnels", async (req, res) => {
    try {
        const periods = {
            "1": 1,
            "7": 7,
            "30": 30,
            "90": 90,
            "all": null
        };

        const period = String(req.query.period || "30");

        if (!Object.prototype.hasOwnProperty.call(periods, period)) {
            return res.status(400).json({
                success: false,
                message: "Invalid date range."
            });
        }

        const days = periods[period];

        const result = await pool.query(`
            WITH events AS (

                SELECT id, visitor_id, event_type, created_at
                FROM analytics_events

                WHERE (
                    $1::integer IS NULL
                    OR created_at >= (
                        (
                            DATE_TRUNC(
                                'day',
                                NOW() AT TIME ZONE 'Asia/Tashkent'
                            )
                            - ($1::integer - 1) * INTERVAL '1 day'
                        ) AT TIME ZONE 'Asia/Tashkent'
                    )
                )

            ),

            visitors AS (

                SELECT DISTINCT ON (visitor_id)
                    visitor_id,
                    id AS visit_id,
                    created_at AS first_visit

                FROM events
                WHERE event_type = 'page_view'
                ORDER BY visitor_id, created_at, id

            ),

            stages AS (

                SELECT
                    v.visitor_id,

                    ts.id AS test_start,
                    tc.id AS test_finish,
                    rc.id AS registration_click,
                    ls.id AS lesson_start,
                    lc.id AS lesson_finish

                FROM visitors v

                LEFT JOIN LATERAL (
                    SELECT id, created_at
                    FROM events e
                    WHERE e.visitor_id = v.visitor_id
                    AND e.event_type = 'test_started'
                    AND (e.created_at, e.id) >
                        (v.first_visit, v.visit_id)
                    ORDER BY e.created_at, e.id
                    LIMIT 1
                ) ts ON true

                LEFT JOIN LATERAL (
                    SELECT id
                    FROM events e
                    WHERE e.visitor_id = v.visitor_id
                    AND e.event_type = 'test_completed'
                    AND (e.created_at, e.id) >
                        (ts.created_at, ts.id)
                    ORDER BY e.created_at, e.id
                    LIMIT 1
                ) tc ON true

                LEFT JOIN LATERAL (
                    SELECT id
                    FROM events e
                    WHERE e.visitor_id = v.visitor_id
                    AND e.event_type = 'registration_clicked'
                    AND (e.created_at, e.id) >
                        (v.first_visit, v.visit_id)
                    ORDER BY e.created_at, e.id
                    LIMIT 1
                ) rc ON true

                LEFT JOIN LATERAL (
                    SELECT id, created_at
                    FROM events e
                    WHERE e.visitor_id = v.visitor_id
                    AND e.event_type = 'lesson_started'
                    AND (e.created_at, e.id) >
                        (v.first_visit, v.visit_id)
                    ORDER BY e.created_at, e.id
                    LIMIT 1
                ) ls ON true

                LEFT JOIN LATERAL (
                    SELECT id
                    FROM events e
                    WHERE e.visitor_id = v.visitor_id
                    AND e.event_type = 'lesson_completed'
                    AND (e.created_at, e.id) >
                        (ls.created_at, ls.id)
                    ORDER BY e.created_at, e.id
                    LIMIT 1
                ) lc ON true

            )

            SELECT
                COUNT(*) AS visitors,

                COUNT(test_start) AS test_started,

                COUNT(test_finish) AS test_completed,

                COUNT(registration_click) AS registration_clicked,

                COUNT(lesson_start) AS lesson_started,

                COUNT(lesson_finish) AS lesson_completed

            FROM stages

        `, [days]);

        const stats = result.rows[0];

        function rate(completed, started) {
            const total = Number(started);

            if (total === 0) return null;

            return Number(
                (Number(completed) / total * 100).toFixed(1)
            );
        }

        res.json({
            success: true,
            period: period,

            funnels: {
                visitors: Number(stats.visitors),

                test: {
                    started: Number(stats.test_started),
                    completed: Number(stats.test_completed),

                    start_rate: rate(
                        stats.test_started,
                        stats.visitors
                    ),

                    completion_rate: rate(
                        stats.test_completed,
                        stats.test_started
                    )
                },

                registration: {
                    clicked: Number(
                        stats.registration_clicked
                    ),

                    click_rate: rate(
                        stats.registration_clicked,
                        stats.visitors
                    )
                },

                learning: {
                    started: Number(stats.lesson_started),
                    completed: Number(stats.lesson_completed),

                    start_rate: rate(
                        stats.lesson_started,
                        stats.visitors
                    ),

                    completion_rate: rate(
                        stats.lesson_completed,
                        stats.lesson_started
                    )
                }
            }
        });

    } catch (error) {
        console.error("Funnels error:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to load funnels."
        });
    }
});

module.exports = router;
