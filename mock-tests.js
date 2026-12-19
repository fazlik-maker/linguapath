const express = require("express");
const router = express.Router();
const pool = require("../db");

router.get("/", async (req, res) => {
    try {
        res.set("Cache-Control", "no-store");

        const result = await pool.query(`
            SELECT
                m.id,
                m.mock_number,
                m.title,
                m.exam_type,

                COUNT(s.id)::INTEGER
                    AS available_sections,

                (COUNT(s.id) = 4)
                    AS full_mock_available,

                COALESCE(
                    JSONB_AGG(
                        JSONB_BUILD_OBJECT(
                            'id', s.id,
                            'section', s.section,
                            'title', s.title,
                            'duration_minutes',
                                s.duration_minutes
                        )
                        ORDER BY CASE s.section
                            WHEN 'reading' THEN 1
                            WHEN 'listening' THEN 2
                            WHEN 'writing' THEN 3
                            WHEN 'speaking' THEN 4
                        END
                    ) FILTER (WHERE s.id IS NOT NULL),
                    '[]'::JSONB
                ) AS sections

            FROM mock_tests m

            JOIN test_sections s
                ON s.mock_id = m.id
                AND s.status = 'published'

            WHERE m.status = 'published'
                AND m.license_status = 'approved'

            GROUP BY m.id

            ORDER BY m.mock_number ASC
        `);

        res.json({
            success: true,
            total: result.rows.length,
            mock_tests: result.rows
        });

    } catch (error) {
        console.error("Mock tests API error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load mock tests"
        });
    }
});
router.get("/:mockNumber", async (req, res) => {
    try {
        res.set("Cache-Control", "no-store");

        const mockNumber = Number(req.params.mockNumber);

        if (
            !Number.isSafeInteger(mockNumber) ||
            mockNumber <= 0 ||
            mockNumber > 2147483647
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid mock test number"
            });
        }

        const result = await pool.query(`
            SELECT
                m.id,
                m.mock_number,
                m.title,
                m.exam_type,

                COUNT(s.id)::INTEGER
                    AS available_sections,

                (COUNT(s.id) = 4)
                    AS full_mock_available,

                JSONB_AGG(
                    JSONB_BUILD_OBJECT(
                        'id', s.id,
                        'section', s.section,
                        'title', s.title,
                        'instructions', s.instructions,
                        'duration_minutes', s.duration_minutes
                    )
                    ORDER BY CASE s.section
                        WHEN 'reading' THEN 1
                        WHEN 'listening' THEN 2
                        WHEN 'writing' THEN 3
                        WHEN 'speaking' THEN 4
                    END
                ) AS sections

            FROM mock_tests m

            JOIN test_sections s
                ON s.mock_id = m.id
                AND s.status = 'published'

            WHERE m.mock_number = $1
                AND m.status = 'published'
                AND m.license_status = 'approved'

            GROUP BY m.id
        `, [mockNumber]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Mock test not found"
            });
        }

        res.json({
            success: true,
            mock_test: result.rows[0]
        });

    } catch (error) {
        console.error("Mock test details error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load mock test"
        });
    }
});
const ALLOWED_SECTIONS = new Set([
    "reading",
    "listening",
    "writing",
    "speaking"
]);

router.get(
    "/:mockNumber/sections/:sectionName",
    async (req, res) => {

        res.set("Cache-Control", "no-store");

        try {
            const mockNumber = Number(
                req.params.mockNumber
            );

            const sectionName = String(
                req.params.sectionName
            ).trim().toLowerCase();

            // Validate mock number

            if (
                !/^[1-9]\d*$/.test(req.params.mockNumber) ||
                !Number.isSafeInteger(mockNumber) ||
                mockNumber > 2147483647
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid mock test number"
                });
            }

            // Validate section

            if (!ALLOWED_SECTIONS.has(sectionName)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid section"
                });
            }

            // Temporary access protection

            const isFreeSection =
                mockNumber === 1 &&
                ["reading", "listening"].includes(
                    sectionName
                );

            if (!isFreeSection) {
                if (!req.session?.userId) {
                    return res.status(401).json({
                        success: false,
                        message: "Authentication required"
                    });
                }

                const userResult = await pool.query(`
                    SELECT role
                    FROM users
                    WHERE id = $1
                `, [req.session.userId]);

                const role = userResult.rows[0]?.role;

                if (!["admin", "ceo"].includes(role)) {
                    return res.status(403).json({
                        success: false,
                        code: "SUBSCRIPTION_REQUIRED",
                        message: "Access required"
                    });
                }
            }

            // Load published and approved content

            const result = await pool.query(`
                SELECT
                    m.mock_number,
                    m.title AS mock_title,
                    m.exam_type,

                    s.id AS section_id,
                    s.section,
                    s.title AS section_title,
                    s.instructions AS section_instructions,
                    s.duration_minutes,

                    p.id AS part_id,
                    p.position AS part_position,
                    p.title AS part_title,
                    p.instructions AS part_instructions,
                    p.passage,

                    q.id AS question_id,
                    q.position AS question_position,
                    q.question_type,
                    q.question_text,
                    q.options,
                    q.points

                FROM mock_tests m

                JOIN test_sections s
                    ON s.mock_id = m.id

                LEFT JOIN test_parts p
                    ON p.section_id = s.id

                LEFT JOIN test_questions q
                    ON q.part_id = p.id

                WHERE m.mock_number = $1
                    AND s.section = $2
                    AND m.status = 'published'
                    AND s.status = 'published'
                    AND m.license_status = 'approved'

                ORDER BY
                    p.position ASC,
                    q.position ASC

            `, [mockNumber, sectionName]);

            if (result.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Mock test section not found"
                });
            }

            const section = result.rows[0];
            const partsMap = new Map();

            // Build structured exam content

            for (const row of result.rows) {

                if (row.part_id === null) {
                    continue;
                }

                if (!partsMap.has(row.part_id)) {
                    partsMap.set(row.part_id, {
                        id: row.part_id,
                        position: row.part_position,
                        title: row.part_title,
                        instructions: row.part_instructions,
                        passage: row.passage,
                        questions: []
                    });
                }

                if (row.question_id !== null) {

                    const safeOptions =
                        Array.isArray(row.options)
                            ? row.options.filter(
                                option =>
                                    typeof option === "string"
                            )
                            : [];

                    partsMap
                        .get(row.part_id)
                        .questions.push({
                            id: row.question_id,
                            position: row.question_position,
                            type: row.question_type,
                            text: row.question_text,
                            options: safeOptions,
                            points: row.points
                        });
                }
            }

            return res.json({
                success: true,

                mock_test: {
                    number: section.mock_number,
                    title: section.mock_title,
                    exam_type: section.exam_type
                },

                section: {
                    id: section.section_id,
                    name: section.section,
                    title: section.section_title,
                    instructions:
                        section.section_instructions,
                    duration_minutes:
                        section.duration_minutes,
                    parts: Array.from(
                        partsMap.values()
                    )
                }
            });

        } catch (error) {

            console.error(
                "Mock test section API error:",
                error
            );

            return res.status(500).json({
                success: false,
                message: "Unable to load mock test section"
            });
        }
    }
);
module.exports = router;