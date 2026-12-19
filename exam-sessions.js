const express = require("express");
const crypto = require("crypto");
const pool = require("../db");

const router = express.Router();

const ALLOWED_SECTIONS = new Set([
    "reading",
    "listening",
    "writing",
    "speaking"
]);

// Start exam session

router.post("/start", async (req, res) => {

    res.set("Cache-Control", "no-store");

    const mockNumber = req.body?.mockNumber;
    const sectionName = req.body?.section;

    // Validate request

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

    if (!ALLOWED_SECTIONS.has(sectionName)) {
        return res.status(400).json({
            success: false,
            message: "Invalid section"
        });
    }

    let client;

    try {

        const userId = req.session?.userId || null;

        const isFreeSection =
            mockNumber === 1 &&
            ["reading", "listening"].includes(sectionName);

        let guestTokenHash = null;

        // Guest identification

        if (!userId) {

            if (!isFreeSection) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required"
                });
            }

            if (!req.session.guestExamToken) {

                req.session.guestExamToken =
                    crypto.randomBytes(32).toString("hex");

                await new Promise((resolve, reject) => {
                    req.session.save(error => {
                        if (error) reject(error);
                        else resolve();
                    });
                });
            }

            guestTokenHash = crypto
                .createHash("sha256")
                .update(req.session.guestExamToken)
                .digest("hex");
        }

        client = await pool.connect();

        await client.query("BEGIN");

        // Check account and access

        if (userId) {

            const userResult = await client.query(`
                SELECT id, role
                FROM users
                WHERE id = $1
            `, [userId]);

            const user = userResult.rows[0];

            if (!user) {
                await client.query("ROLLBACK");

                return res.status(401).json({
                    success: false,
                    message: "Invalid account"
                });
            }

            if (
                !isFreeSection &&
                !["admin", "ceo"].includes(user.role)
            ) {
                await client.query("ROLLBACK");

                return res.status(403).json({
                    success: false,
                    code: "SUBSCRIPTION_REQUIRED",
                    message: "Access required"
                });
            }
        }

        // Find exam section

        const sectionResult = await client.query(`
            SELECT
                s.id,
                s.section,
                s.title,
                s.duration_minutes
            FROM test_sections s

            JOIN mock_tests m
                ON m.id = s.mock_id

            WHERE m.mock_number = $1
                AND s.section = $2
                AND m.status = 'published'
                AND s.status = 'published'
                AND m.license_status = 'approved'

                AND EXISTS (
                    SELECT 1
                    FROM test_parts p
                    JOIN test_questions q
                        ON q.part_id = p.id
                    WHERE p.section_id = s.id
                )

            FOR SHARE OF m, s

        `, [mockNumber, sectionName]);

        if (sectionResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "Exam section not available"
            });
        }

        const section = sectionResult.rows[0];

        // Serialize exam starts for the same owner

        const ownerKey = userId
            ? `user:${userId}`
            : `guest:${guestTokenHash}`;

        await client.query(`
            SELECT pg_advisory_xact_lock(
                hashtextextended($1, 0)
            )
        `, [ownerKey]);

        // Expire old sessions

        await client.query(`
            UPDATE exam_sessions
            SET status = 'expired'
            WHERE status = 'active'
                AND expires_at <= NOW()
                AND (
                    user_id = $1
                    OR guest_token_hash = $2
                )
        `, [userId, guestTokenHash]);

        // Find existing active exam

        const activeResult = await client.query(`
            SELECT
                id,
                section_id,
                status,
                started_at,
                expires_at
            FROM exam_sessions
            WHERE status = 'active'
                AND (
                    user_id = $1
                    OR guest_token_hash = $2
                )
            LIMIT 1
        `, [userId, guestTokenHash]);

        if (activeResult.rows.length > 0) {

            const activeExam = activeResult.rows[0];

            if (
                String(activeExam.section_id) ===
                String(section.id)
            ) {

                await client.query("COMMIT");

                return res.json({
                    success: true,
                    resumed: true,
                    session: activeExam
                });
            }

            await client.query("ROLLBACK");

            return res.status(409).json({
                success: false,
                code: "ACTIVE_EXAM_EXISTS",
                message: "You already have an active exam"
            });
        }

        // Create a new exam

        const sessionId = crypto.randomUUID();

        const result = await client.query(`
            INSERT INTO exam_sessions (
                id,
                user_id,
                guest_token_hash,
                section_id,
                started_at,
                expires_at
            )
            VALUES (
                $1,
                $2,
                $3,
                $4,
                NOW(),
                NOW() + make_interval(mins => $5::INTEGER)
            )
            RETURNING
                id,
                section_id,
                status,
                started_at,
                expires_at
        `, [
            sessionId,
            userId,
            guestTokenHash,
            section.id,
            section.duration_minutes
        ]);

        await client.query("COMMIT");

        return res.status(201).json({
            success: true,
            resumed: false,
            session: result.rows[0]
        });

    } catch (error) {

        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                code: "ACTIVE_EXAM_EXISTS",
                message: "An active exam already exists"
            });
        }

        console.error("Start exam error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to start exam"
        });

    } finally {

        if (client) {
            client.release();
        }
    }
});
// Get active exam session

router.get("/active", async (req, res) => {

    res.set("Cache-Control", "no-store");

    try {

        const userId = req.session?.userId || null;

        const guestToken = req.session?.guestExamToken;

        const guestTokenHash =
            !userId && guestToken
                ? crypto
                    .createHash("sha256")
                    .update(guestToken)
                    .digest("hex")
                : null;

        // No identified exam owner

        if (!userId && !guestTokenHash) {

            return res.json({
                success: true,
                active: false,
                session: null
            });
        }

        // Mark expired sessions

        await pool.query(`
            UPDATE exam_sessions

            SET status = 'expired'

            WHERE status = 'active'
                AND expires_at <= clock_timestamp()
                AND (
                    user_id = $1
                    OR guest_token_hash = $2
                )
        `, [userId, guestTokenHash]);

        // Recover active exam

        const result = await pool.query(`
            SELECT
                e.id,
                e.section_id,
                e.status,
                e.started_at,
                e.expires_at,
                e.last_activity_at,

                m.mock_number,
                m.title AS mock_title,

                s.section,
                s.title AS section_title,
                s.duration_minutes,

                clock_timestamp() AS server_time,

                GREATEST(
                    0,
                    CEIL(
                        EXTRACT(
                            EPOCH FROM (
                                e.expires_at -
                                clock_timestamp()
                            )
                        )
                    )
                )::INTEGER AS remaining_seconds

            FROM exam_sessions e

            JOIN test_sections s
                ON s.id = e.section_id

            JOIN mock_tests m
                ON m.id = s.mock_id

            WHERE e.status = 'active'
                AND e.expires_at > clock_timestamp()

                AND m.status = 'published'
                AND s.status = 'published'
                AND m.license_status = 'approved'

                AND (
                    e.user_id = $1
                    OR e.guest_token_hash = $2
                )

            ORDER BY e.started_at DESC

            LIMIT 1

        `, [userId, guestTokenHash]);

        if (result.rows.length === 0) {

            return res.json({
                success: true,
                active: false,
                session: null
            });
        }

        return res.json({
            success: true,
            active: true,
            session: result.rows[0]
        });

    } catch (error) {

        console.error(
            "Exam session recovery error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Unable to recover exam session"
        });
    }
});
// Save exam answer

router.post("/:sessionId/answer", async (req, res) => {

    res.set("Cache-Control", "no-store");

    const sessionId = req.params.sessionId;

    const { questionId, answer } = req.body || {};

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    // Validate session ID

    if (!uuidPattern.test(sessionId)) {
        return res.status(400).json({
            success: false,
            message: "Invalid session ID"
        });
    }

    // Validate question ID

    if (
        !["string", "number"].includes(typeof questionId) ||
        (typeof questionId === "number" &&
            !Number.isSafeInteger(questionId)) ||
        !/^[1-9]\d{0,18}$/.test(String(questionId)) ||
        BigInt(questionId) > 9223372036854775807n
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid question ID"
        });
    }

    // Validate answer

    if (
        typeof answer !== "string" ||
        answer.length > 20000 ||
        answer.includes("\u0000")
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid answer"
        });
    }

    let client;

    try {

        // Identify exam owner

        const userId = req.session?.userId || null;

        const guestToken = req.session?.guestExamToken;

        const guestTokenHash =
            !userId && guestToken
                ? crypto
                    .createHash("sha256")
                    .update(guestToken)
                    .digest("hex")
                : null;

        if (!userId && !guestTokenHash) {

            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        client = await pool.connect();

        await client.query("BEGIN");

        // Lock and verify exam session

        const sessionResult = await client.query(`
            SELECT
                e.id,
                e.section_id,
                e.status,
                e.expires_at,

                m.mock_number,
                m.status AS mock_status,
                m.license_status,

                s.section,
                s.status AS section_status

            FROM exam_sessions e

            JOIN test_sections s
                ON s.id = e.section_id

            JOIN mock_tests m
                ON m.id = s.mock_id

            WHERE e.id = $1

                AND (
                    e.user_id = $2
                    OR e.guest_token_hash = $3
                )

            FOR UPDATE OF e
            FOR SHARE OF m, s

        `, [
            sessionId,
            userId,
            guestTokenHash
        ]);

        if (sessionResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "Exam session not found"
            });
        }

        const exam = sessionResult.rows[0];

        // Check exam status

        if (exam.status !== "active") {

            await client.query("ROLLBACK");

            return res.status(409).json({
                success: false,
                message: "Exam is no longer active"
            });
        }

        // Check content availability

        if (
            exam.mock_status !== "published" ||
            exam.section_status !== "published" ||
            exam.license_status !== "approved"
        ) {
            await client.query("ROLLBACK");

            return res.status(403).json({
                success: false,
                message: "Exam content is unavailable"
            });
        }

        // Temporary access protection

        const isFreeSection =
            exam.mock_number === 1 &&
            ["reading", "listening"].includes(
                exam.section
            );

        if (!isFreeSection) {

            const userResult = await client.query(`
                SELECT role
                FROM users
                WHERE id = $1
            `, [userId]);

            const role = userResult.rows[0]?.role;

            if (!["admin", "ceo"].includes(role)) {

                await client.query("ROLLBACK");

                return res.status(403).json({
                    success: false,
                    message: "Access required"
                });
            }
        }

        // Verify question belongs to this exam

        const questionResult = await client.query(`
            SELECT
                q.id,
                q.options,
                q.question_type

            FROM test_questions q

            JOIN test_parts p
                ON p.id = q.part_id

            WHERE q.id = $1
                AND p.section_id = $2

            FOR SHARE OF q, p

        `, [
            String(questionId),
            exam.section_id
        ]);

        if (questionResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(400).json({
                success: false,
                message: "Question does not belong to this exam"
            });
        }

        const question = questionResult.rows[0];

        // Validate selectable answer

        if (
            Array.isArray(question.options) &&
            question.options.length > 0 &&
            answer !== "" &&
            !question.options.includes(answer)
        ) {
            await client.query("ROLLBACK");

            return res.status(400).json({
                success: false,
                message: "Invalid answer option"
            });
        }

        // Check server deadline and save atomically

        const saveResult = await client.query(`
            WITH valid_session AS (

                UPDATE exam_sessions

                SET last_activity_at = clock_timestamp()

                WHERE id = $1
                    AND status = 'active'
                    AND expires_at > clock_timestamp()

                RETURNING id

            )

            INSERT INTO exam_session_answers (
                session_id,
                question_id,
                answer
            )

            SELECT
                id,
                $2,
                $3::JSONB

            FROM valid_session

            ON CONFLICT (session_id, question_id)

            DO UPDATE SET

                answer = EXCLUDED.answer,
                updated_at = clock_timestamp(),
                is_correct = NULL,
                awarded_points = NULL

            RETURNING
                question_id,
                answer,
                updated_at

        `, [
            sessionId,
            String(questionId),
            JSON.stringify(answer)
        ]);

        // Reject answers after time expires

        if (saveResult.rows.length === 0) {

            await client.query(`
                UPDATE exam_sessions
                SET status = 'expired'
                WHERE id = $1
                    AND status = 'active'
                    AND expires_at <= clock_timestamp()
            `, [sessionId]);

            await client.query("COMMIT");

            return res.status(409).json({
                success: false,
                code: "EXAM_EXPIRED",
                message: "Exam time has expired"
            });
        }

        await client.query("COMMIT");

        return res.json({
            success: true,
            saved: true,
            answer: saveResult.rows[0]
        });

    } catch (error) {

        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Save exam answer error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to save answer"
        });

    } finally {

        if (client) {
            client.release();
        }
    }
});
// Recover saved exam answers

router.get("/:sessionId/answers", async (req, res) => {

    res.set("Cache-Control", "no-store");

    const sessionId = req.params.sessionId;

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(sessionId)) {
        return res.status(400).json({
            success: false,
            message: "Invalid session ID"
        });
    }

    try {

        // Identify exam owner

        const userId = req.session?.userId || null;

        const guestToken = req.session?.guestExamToken;

        const guestTokenHash =
            !userId && guestToken
                ? crypto
                    .createHash("sha256")
                    .update(guestToken)
                    .digest("hex")
                : null;

        if (!userId && !guestTokenHash) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        // Recover session and saved answers

        const result = await pool.query(`
            SELECT
                e.id,
                e.section_id,
                e.status,
                e.started_at,
                e.expires_at,

                m.mock_number,
                m.status AS mock_status,
                m.license_status,

                s.section,
                s.status AS section_status,

                u.role,

                statement_timestamp() AS server_time,

                GREATEST(
                    0,
                    CEIL(
                        EXTRACT(
                            EPOCH FROM (
                                e.expires_at -
                                statement_timestamp()
                            )
                        )
                    )
                )::INTEGER AS remaining_seconds,

                COALESCE(
                    (
                        SELECT JSONB_AGG(
                            JSONB_BUILD_OBJECT(
                                'question_id',
                                    a.question_id::TEXT,
                                'answer',
                                    a.answer,
                                'updated_at',
                                    a.updated_at
                            )
                            ORDER BY a.question_id
                        )
                        FROM exam_session_answers a

                        JOIN test_questions q
                            ON q.id = a.question_id

                        JOIN test_parts p
                            ON p.id = q.part_id

                        WHERE a.session_id = e.id
                            AND p.section_id = e.section_id
                    ),
                    '[]'::JSONB
                ) AS answers

            FROM exam_sessions e

            JOIN test_sections s
                ON s.id = e.section_id

            JOIN mock_tests m
                ON m.id = s.mock_id

            LEFT JOIN users u
                ON u.id = e.user_id

            WHERE e.id = $1

                AND (
                    e.user_id = $2
                    OR e.guest_token_hash = $3
                )

        `, [
            sessionId,
            userId,
            guestTokenHash
        ]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Exam session not found"
            });
        }

        const exam = result.rows[0];

        // Check content availability

        if (
            exam.mock_status !== "published" ||
            exam.section_status !== "published" ||
            exam.license_status !== "approved"
        ) {
            return res.status(403).json({
                success: false,
                message: "Exam content is unavailable"
            });
        }

        // Temporary access protection

        const isFreeSection =
            exam.mock_number === 1 &&
            ["reading", "listening"].includes(
                exam.section
            );

        if (
            !isFreeSection &&
            !["admin", "ceo"].includes(exam.role)
        ) {
            return res.status(403).json({
                success: false,
                message: "Access required"
            });
        }

        // Check exam status and deadline

        if (
            exam.status === "active" &&
            exam.remaining_seconds === 0
        ) {
            await pool.query(`
                UPDATE exam_sessions
                SET status = 'expired'
                WHERE id = $1
                    AND status = 'active'
                    AND expires_at <= clock_timestamp()
            `, [sessionId]);

            exam.status = "expired";
        }

        if (exam.status !== "active") {
            return res.status(409).json({
                success: false,
                code: "EXAM_NOT_ACTIVE",
                status: exam.status,
                message: "Exam is no longer active"
            });
        }

        // Return saved answers

        return res.json({
            success: true,

            session: {
                id: exam.id,
                section_id: exam.section_id,
                status: exam.status,
                started_at: exam.started_at,
                expires_at: exam.expires_at,
                server_time: exam.server_time,
                remaining_seconds:
                    exam.remaining_seconds
            },

            saved_answers: exam.answers.length,

            answers: exam.answers
        });

    } catch (error) {

        console.error(
            "Recover exam answers error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Unable to recover exam answers"
        });
    }
});
// Finish exam session

router.post("/:sessionId/finish", async (req, res) => {

    res.set("Cache-Control", "no-store");

    const sessionId = req.params.sessionId;

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(sessionId)) {
        return res.status(400).json({
            success: false,
            message: "Invalid session ID"
        });
    }

    let client;

    try {

        // Identify exam owner

        const userId = req.session?.userId || null;

        const guestToken = req.session?.guestExamToken;

        const guestTokenHash =
            !userId && guestToken
                ? crypto
                    .createHash("sha256")
                    .update(guestToken)
                    .digest("hex")
                : null;

        if (!userId && !guestTokenHash) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        client = await pool.connect();

        await client.query("BEGIN");

        // Lock exam session

        const sessionResult = await client.query(`
            SELECT
                e.id,
                e.section_id,
                e.status,
                e.started_at,
                e.expires_at,
                e.completed_at,

                m.mock_number,
                m.status AS mock_status,
                m.license_status,

                s.section,
                s.status AS section_status

            FROM exam_sessions e

            JOIN test_sections s
                ON s.id = e.section_id

            JOIN mock_tests m
                ON m.id = s.mock_id

            WHERE e.id = $1

                AND (
                    e.user_id = $2
                    OR e.guest_token_hash = $3
                )

            FOR UPDATE OF e
            FOR SHARE OF m, s

        `, [
            sessionId,
            userId,
            guestTokenHash
        ]);

        if (sessionResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "Exam session not found"
            });
        }

        const exam = sessionResult.rows[0];

        // Check content availability

        if (
            exam.mock_status !== "published" ||
            exam.section_status !== "published" ||
            exam.license_status !== "approved"
        ) {

            await client.query("ROLLBACK");

            return res.status(403).json({
                success: false,
                message: "Exam content is unavailable"
            });
        }

        // Temporary access protection

        const isFreeSection =
            exam.mock_number === 1 &&
            ["reading", "listening"].includes(
                exam.section
            );

        if (!isFreeSection) {

            const userResult = await client.query(`
                SELECT role
                FROM users
                WHERE id = $1
            `, [userId]);

            const role = userResult.rows[0]?.role;

            if (!["admin", "ceo"].includes(role)) {

                await client.query("ROLLBACK");

                return res.status(403).json({
                    success: false,
                    message: "Access required"
                });
            }
        }

        // Prevent finishing cancelled exams

        if (exam.status === "cancelled") {

            await client.query("ROLLBACK");

            return res.status(409).json({
                success: false,
                message: "Exam has been cancelled"
            });
        }

        // Prevent duplicate completion

        if (exam.status === "completed") {

            await client.query("COMMIT");

            return res.json({
                success: true,
                already_completed: true,
                session: {
                    id: exam.id,
                    status: exam.status,
                    completed_at: exam.completed_at
                }
            });
        }

        // Count questions and saved answers

        const statsResult = await client.query(`
            SELECT

                COUNT(q.id)::INTEGER
                    AS total_questions,

                COUNT(a.id) FILTER (
                    WHERE a.answer IS NOT NULL
                        AND a.answer <> '""'::JSONB
                        AND a.answer <> 'null'::JSONB
                )::INTEGER AS answered_questions

            FROM test_questions q

            JOIN test_parts p
                ON p.id = q.part_id

            LEFT JOIN exam_session_answers a
                ON a.question_id = q.id
                AND a.session_id = $1

            WHERE p.section_id = $2

        `, [
            sessionId,
            exam.section_id
        ]);

        const stats = statsResult.rows[0];

        if (stats.total_questions === 0) {

            await client.query("ROLLBACK");

            return res.status(409).json({
                success: false,
                message: "Exam contains no questions"
            });
        }

        // Complete exam

        const completedResult = await client.query(`
            UPDATE exam_sessions

            SET
                status = 'completed',

                completed_at = LEAST(
                    clock_timestamp(),
                    expires_at
                ),

                last_activity_at = clock_timestamp(),

                total_questions = $2

            WHERE id = $1

                AND status IN (
                    'active',
                    'expired'
                )

            RETURNING
                id,
                section_id,
                status,
                started_at,
                expires_at,
                completed_at,
                total_questions

        `, [
            sessionId,
            stats.total_questions
        ]);

        const completedExam = completedResult.rows[0];

        await client.query("COMMIT");

        return res.json({
            success: true,

            already_completed: false,

            session: completedExam,

            summary: {
                total_questions:
                    stats.total_questions,

                answered_questions:
                    stats.answered_questions,

                unanswered_questions:
                    stats.total_questions -
                    stats.answered_questions,

                timed_out:
                    new Date(completedExam.completed_at)
                        .getTime() >=
                    new Date(completedExam.expires_at)
                        .getTime()
            },

            scoring_status: "pending"
        });

    } catch (error) {

        if (client) {
            await client.query("ROLLBACK")
                .catch(() => {});
        }

        console.error("Finish exam error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to finish exam"
        });

    } finally {

        if (client) {
            client.release();
        }
    }
});
// Normalize objective exam answers

function normalizeExamAnswer(value) {

    if (typeof value !== "string") {
        return "";
    }

    return value
        .normalize("NFC")
        .trim()
        .replace(/\s+/g, " ")
        .toLowerCase();
}


// Automatic exam scoring

router.post("/:sessionId/score", async (req, res) => {

    res.set("Cache-Control", "no-store");

    const sessionId = req.params.sessionId;

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(sessionId)) {
        return res.status(400).json({
            success: false,
            message: "Invalid session ID"
        });
    }

    let client;

    try {

        // Identify exam owner

        const userId = req.session?.userId || null;

        const guestToken = req.session?.guestExamToken;

        const guestTokenHash =
            !userId && guestToken
                ? crypto
                    .createHash("sha256")
                    .update(guestToken)
                    .digest("hex")
                : null;

        if (!userId && !guestTokenHash) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        client = await pool.connect();

        await client.query("BEGIN");

        // Lock exam and verify ownership

        const sessionResult = await client.query(`
            SELECT
                e.id,
                e.section_id,
                e.status,
                e.correct_answers,
                e.total_questions,
                e.score_percentage,

                s.section,
                s.status AS section_status,

                m.mock_number,
                m.status AS mock_status,
                m.license_status

            FROM exam_sessions e

            JOIN test_sections s
                ON s.id = e.section_id

            JOIN mock_tests m
                ON m.id = s.mock_id

            WHERE e.id = $1

                AND (
                    e.user_id = $2
                    OR e.guest_token_hash = $3
                )

            FOR UPDATE OF e
            FOR SHARE OF m, s

        `, [
            sessionId,
            userId,
            guestTokenHash
        ]);

        if (sessionResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "Exam session not found"
            });
        }

        const exam = sessionResult.rows[0];

        // Check content availability

        if (
            exam.mock_status !== "published" ||
            exam.section_status !== "published" ||
            exam.license_status !== "approved"
        ) {

            await client.query("ROLLBACK");

            return res.status(403).json({
                success: false,
                message: "Exam content is unavailable"
            });
        }

        // Temporary subscription protection

        const isFreeSection =
            exam.mock_number === 1 &&
            ["reading", "listening"].includes(
                exam.section
            );

        if (!isFreeSection) {

            const userResult = await client.query(`
                SELECT role
                FROM users
                WHERE id = $1
            `, [userId]);

            const role = userResult.rows[0]?.role;

            if (!["admin", "ceo"].includes(role)) {

                await client.query("ROLLBACK");

                return res.status(403).json({
                    success: false,
                    message: "Access required"
                });
            }
        }

        // Exam must be completed

        if (exam.status !== "completed") {

            await client.query("ROLLBACK");

            return res.status(409).json({
                success: false,
                message: "Finish the exam before scoring"
            });
        }

        // Writing and Speaking require AI evaluation

        if (
            !["reading", "listening"].includes(
                exam.section
            )
        ) {

            await client.query("ROLLBACK");

            return res.status(422).json({
                success: false,
                code: "AI_EVALUATION_REQUIRED",
                message: "This section requires AI evaluation"
            });
        }

        // Prevent duplicate scoring

        if (exam.score_percentage !== null) {

            await client.query("COMMIT");

            return res.json({
                success: true,
                already_scored: true,
                result: {
                    session_id: exam.id,
                    correct_answers: exam.correct_answers,
                    total_questions: exam.total_questions,
                    score_percentage: Number(
                        exam.score_percentage
                    )
                }
            });
        }

        // Load questions and answer keys

        const questionsResult = await client.query(`
            SELECT
                q.id AS question_id,
                q.points,
                k.correct_answers,
                a.id AS answer_id,
                a.answer AS user_answer

            FROM test_questions q

            JOIN test_parts p
                ON p.id = q.part_id

            LEFT JOIN answer_keys k
                ON k.question_id = q.id

            LEFT JOIN exam_session_answers a
                ON a.question_id = q.id
                AND a.session_id = $1

            WHERE p.section_id = $2

            ORDER BY p.position, q.position

        `, [
            sessionId,
            exam.section_id
        ]);

        const questions = questionsResult.rows;

        // Validate exam content

        if (
            questions.length === 0 ||
            questions.length !== exam.total_questions
        ) {

            await client.query("ROLLBACK");

            return res.status(409).json({
                success: false,
                message: "Invalid exam question count"
            });
        }

        // Check answer keys

        const invalidKeys = questions.some(question =>

            !Array.isArray(question.correct_answers) ||

            question.correct_answers.length === 0 ||

            question.correct_answers.some(value =>
                typeof value !== "string" ||
                normalizeExamAnswer(value) === ""
            )

        );

        if (invalidKeys) {

            await client.query("ROLLBACK");

            return res.status(409).json({
                success: false,
                message: "Exam answer keys are incomplete"
            });
        }

        let correctAnswers = 0;
        let incorrectAnswers = 0;
        let unansweredQuestions = 0;

        let earnedPoints = 0;
        let totalPoints = 0;

        // Evaluate every question

        for (const question of questions) {

            totalPoints += question.points;

            const userAnswer =
                normalizeExamAnswer(
                    question.user_answer
                );

            const correctOptions =
                question.correct_answers.map(
                    normalizeExamAnswer
                );

            const isAnswered = userAnswer !== "";

            const isCorrect =
                isAnswered &&
                correctOptions.includes(userAnswer);

            const awardedPoints =
                isCorrect ? question.points : 0;

            if (!isAnswered) {

                unansweredQuestions++;

            } else if (isCorrect) {

                correctAnswers++;

            } else {

                incorrectAnswers++;
            }

            earnedPoints += awardedPoints;

            // Save question evaluation

            if (question.answer_id !== null) {

                await client.query(`
                    UPDATE exam_session_answers

                    SET
                        is_correct = $1,
                        awarded_points = $2

                    WHERE id = $3

                `, [
                    isCorrect,
                    awardedPoints,
                    question.answer_id
                ]);
            }
        }

        // Calculate percentage

        const percentage = Number(
            (
                earnedPoints /
                totalPoints *
                100
            ).toFixed(2)
        );

        // Save final result

        await client.query(`
            UPDATE exam_sessions

            SET
                correct_answers = $1,
                total_questions = $2,
                score_percentage = $3

            WHERE id = $4

        `, [
            correctAnswers,
            questions.length,
            percentage,
            sessionId
        ]);

        await client.query("COMMIT");

        return res.json({
            success: true,
            already_scored: false,

            result: {
                session_id: sessionId,

                correct_answers: correctAnswers,

                incorrect_answers: incorrectAnswers,

                unanswered_questions:
                    unansweredQuestions,

                total_questions: questions.length,

                earned_points: earnedPoints,

                total_points: totalPoints,

                score_percentage: percentage
            }
        });

    } catch (error) {

        if (client) {
            await client.query("ROLLBACK")
                .catch(() => {});
        }

        console.error("Exam scoring error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to score exam"
        });

    } finally {

        if (client) {
            client.release();
        }
    }
});
// Get saved exam results

router.get("/:sessionId/results", async (req, res) => {

    res.set("Cache-Control", "no-store");

    const sessionId = req.params.sessionId;

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(sessionId)) {
        return res.status(400).json({
            success: false,
            message: "Invalid session ID"
        });
    }

    try {

        // Identify exam owner

        const userId = req.session?.userId || null;

        const guestToken = req.session?.guestExamToken;

        const guestTokenHash =
            !userId && guestToken
                ? crypto
                    .createHash("sha256")
                    .update(guestToken)
                    .digest("hex")
                : null;

        if (!userId && !guestTokenHash) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        // Load exam results

        const result = await pool.query(`
            SELECT
                e.id AS session_id,
                e.status,
                e.started_at,
                e.expires_at,
                e.completed_at,
                e.correct_answers,
                e.total_questions,
                e.score_percentage,

                m.mock_number,
                m.title AS mock_title,
                m.exam_type,

                s.section,
                s.title AS section_title,

                GREATEST(
                    0,
                    FLOOR(
                        EXTRACT(
                            EPOCH FROM (
                                e.completed_at -
                                e.started_at
                            )
                        )
                    )
                )::INTEGER AS time_spent_seconds,

                (
                    SELECT COUNT(*)::INTEGER

                    FROM exam_session_answers a

                    JOIN test_questions q
                        ON q.id = a.question_id

                    JOIN test_parts p
                        ON p.id = q.part_id

                    WHERE a.session_id = e.id

                        AND p.section_id = e.section_id

                        AND JSONB_TYPEOF(a.answer) = 'string'

                        AND (a.answer #>> '{}')
                            ~ '[^[:space:]]'

                ) AS answered_questions

            FROM exam_sessions e

            JOIN test_sections s
                ON s.id = e.section_id

            JOIN mock_tests m
                ON m.id = s.mock_id

            WHERE e.id = $1

                AND (
                    e.user_id = $2
                    OR e.guest_token_hash = $3
                )

        `, [
            sessionId,
            userId,
            guestTokenHash
        ]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Exam session not found"
            });
        }

        const exam = result.rows[0];

        // Check completion

        if (exam.status !== "completed") {
            return res.status(409).json({
                success: false,
                message: "Exam is not completed"
            });
        }

        // Check scoring status

        if (exam.score_percentage === null) {
            return res.json({
                success: true,
                scoring_status: "pending",
                result: null
            });
        }

        // Calculate statistics

        const totalQuestions = exam.total_questions;

        const correctAnswers = exam.correct_answers;

        const answeredQuestions = exam.answered_questions;

        const incorrectAnswers =
            answeredQuestions - correctAnswers;

        const unansweredQuestions =
            totalQuestions - answeredQuestions;

        // Verify result consistency

        if (
            incorrectAnswers < 0 ||
            unansweredQuestions < 0
        ) {
            return res.status(409).json({
                success: false,
                message: "Exam result is inconsistent"
            });
        }

        // Return saved results

        return res.json({

            success: true,

            scoring_status: "completed",

            result: {

                session_id: exam.session_id,

                mock_number: exam.mock_number,

                mock_title: exam.mock_title,

                exam_type: exam.exam_type,

                section: exam.section,

                section_title: exam.section_title,

                correct_answers: correctAnswers,

                incorrect_answers: incorrectAnswers,

                unanswered_questions:
                    unansweredQuestions,

                answered_questions:
                    answeredQuestions,

                total_questions: totalQuestions,

                score_percentage: Number(
                    exam.score_percentage
                ),

                time_spent_seconds:
                    exam.time_spent_seconds,

                started_at: exam.started_at,

                completed_at: exam.completed_at

            }

        });

    } catch (error) {

        console.error(
            "Get exam results error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Unable to load exam results"
        });
    }
});
// Detailed exam answer analysis

router.get("/:sessionId/analysis", async (req, res) => {

    res.set("Cache-Control", "no-store");

    const sessionId = req.params.sessionId;

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(sessionId)) {
        return res.status(400).json({
            success: false,
            message: "Invalid session ID"
        });
    }

    try {

        // Identify exam owner

        const userId = req.session?.userId || null;

        const guestToken = req.session?.guestExamToken;

        const guestTokenHash =
            !userId && guestToken
                ? crypto
                    .createHash("sha256")
                    .update(guestToken)
                    .digest("hex")
                : null;

        if (!userId && !guestTokenHash) {

            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        // Verify exam ownership and availability

        const result = await pool.query(`
            SELECT
                e.id,
                e.status,
                e.correct_answers,
                e.total_questions,
                e.score_percentage,

                m.mock_number,
                m.title AS mock_title,
                m.status AS mock_status,
                m.license_status,

                s.section,
                s.status AS section_status,
                s.title AS section_title,

                CASE
                    WHEN e.status = 'completed'
                        AND e.score_percentage IS NOT NULL
                        AND m.status = 'published'
                        AND s.status = 'published'
                        AND m.license_status = 'approved'
                    THEN COALESCE(
                        (
                            SELECT JSONB_AGG(
                                JSONB_BUILD_OBJECT(
                                    'part_id', p.id::TEXT,
                                    'position', p.position,
                                    'title', p.title,
                                    'passage', p.passage,

                                    'questions', COALESCE(
                                        (
                                            SELECT JSONB_AGG(
                                                JSONB_BUILD_OBJECT(
                                                    'id', q.id::TEXT,
                                                    'position', q.position,
                                                    'type', q.question_type,
                                                    'text', q.question_text,
                                                    'options', q.options,

                                                    'user_answer', a.answer,

                                                    'correct_answers',
                                                        k.correct_answers,

                                                    'explanation',
                                                        k.explanation,
                                                        
                                                        'explanation_details',
    k.explanation_details,
                                                    'evidence',
                                                        k.evidence,

                                                    'is_correct',
                                                        COALESCE(
                                                            a.is_correct,
                                                            false
                                                        ),

                                                    'awarded_points',
                                                        COALESCE(
                                                            a.awarded_points,
                                                            0
                                                        ),

                                                    'max_points',
                                                        q.points
                                                )
                                                ORDER BY q.position
                                            )

                                            FROM test_questions q

                                            LEFT JOIN answer_keys k
                                                ON k.question_id = q.id

                                            LEFT JOIN exam_session_answers a
                                                ON a.question_id = q.id
                                                AND a.session_id = e.id

                                            WHERE q.part_id = p.id
                                        ),
                                        '[]'::JSONB
                                    )
                                )
                                ORDER BY p.position
                            )

                            FROM test_parts p

                            WHERE p.section_id = s.id
                        ),
                        '[]'::JSONB
                    )

                    ELSE NULL

                END AS parts

            FROM exam_sessions e

            JOIN test_sections s
                ON s.id = e.section_id

            JOIN mock_tests m
                ON m.id = s.mock_id

            WHERE e.id = $1

                AND (
                    e.user_id = $2
                    OR e.guest_token_hash = $3
                )

        `, [
            sessionId,
            userId,
            guestTokenHash
        ]);

        if (result.rows.length === 0) {

            return res.status(404).json({
                success: false,
                message: "Exam session not found"
            });
        }

        const exam = result.rows[0];

        // Check content availability

        if (
            exam.mock_status !== "published" ||
            exam.section_status !== "published" ||
            exam.license_status !== "approved"
        ) {

            return res.status(403).json({
                success: false,
                message: "Exam content is unavailable"
            });
        }

        // Prevent early answer disclosure

        if (exam.status !== "completed") {

            return res.status(409).json({
                success: false,
                message: "Finish the exam before viewing analysis"
            });
        }

        if (exam.score_percentage === null) {

            return res.status(409).json({
                success: false,
                message: "Exam has not been scored"
            });
        }

        // Objective sections only

        if (
            !["reading", "listening"].includes(
                exam.section
            )
        ) {

            return res.status(422).json({
                success: false,
                message: "AI analysis is required for this section"
            });
        }

        let correct = 0;
        let incorrect = 0;
        let unanswered = 0;

        // Classify each answer

        for (const part of exam.parts) {

            for (const question of part.questions) {

                const hasAnswer =
                    normalizeExamAnswer(
                        question.user_answer
                    ) !== "";

                if (!hasAnswer) {

                    question.answer_status = "unanswered";

                    unanswered++;

                } else if (question.is_correct) {

                    question.answer_status = "correct";

                    correct++;

                } else {

                    question.answer_status = "incorrect";

                    incorrect++;
                }
            }
        }

        // Verify result consistency

        if (
            correct !== exam.correct_answers ||
            correct + incorrect + unanswered !==
                exam.total_questions
        ) {

            return res.status(409).json({
                success: false,
                message: "Exam analysis is inconsistent"
            });
        }

        return res.json({

            success: true,

            exam: {

                session_id: exam.id,

                mock_number: exam.mock_number,

                mock_title: exam.mock_title,

                section: exam.section,

                section_title: exam.section_title

            },

            summary: {

                correct_answers: correct,

                incorrect_answers: incorrect,

                unanswered_questions: unanswered,

                total_questions: exam.total_questions,

                score_percentage: Number(
                    exam.score_percentage
                )

            },

            parts: exam.parts

        });

    } catch (error) {

        console.error(
            "Exam analysis error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Unable to load exam analysis"
        });
    }
});
module.exports = router;