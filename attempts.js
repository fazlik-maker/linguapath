
const express = require("express");
const pool = require("../db");
const test = require("../data/reading-demo");

const router = express.Router();

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");

    if (!req.session?.userId) {
        return res.status(401).json({
            success: false,
            message: "Please log in."
        });
    }

    next();
});

// Save a completed test
router.post("/", async (req, res) => {
    const { testId, attemptId, answers } = req.body || {};

    if (
        !req.is("application/json") ||
        testId !== test.id ||
        typeof attemptId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attemptId) ||
        !Array.isArray(answers) ||
        answers.length !== test.questions.length
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid test data."
        });
    }

    const checkedAnswers = [];

    for (const question of test.questions) {
        const matches = answers.filter(
            answer => answer?.questionId === question.id
        );

        if (matches.length !== 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid question data."
            });
        }

        const selected = matches[0].selectedAnswer;

        if (
            selected !== null &&
            !question.options.includes(selected)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid answer."
            });
        }

        checkedAnswers.push({
            question,
            selected,
            isCorrect: selected === question.correctAnswer
        });
    }

    const correct = checkedAnswers.filter(
        answer => answer.isCorrect
    ).length;

    let client;

    try {
        client = await pool.connect();
        await client.query("BEGIN");

        const result = await client.query(
            `INSERT INTO test_attempts
                (
                    user_id,
                    client_attempt_id,
                    test_id,
                    section,
                    correct_answers,
                    total_questions
                )
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (user_id, client_attempt_id)
             DO NOTHING
             RETURNING id`,
            [
                req.session.userId,
                attemptId,
                test.id,
                test.section,
                correct,
                test.questions.length
            ]
        );

        if (result.rows.length === 0) {
            const existing = await client.query(
                `SELECT id FROM test_attempts
                 WHERE user_id = $1
                 AND client_attempt_id = $2`,
                [req.session.userId, attemptId]
            );

            await client.query("COMMIT");

            return res.json({
                success: true,
                attemptId: existing.rows[0].id
            });
        }

        const savedId = result.rows[0].id;

        for (const answer of checkedAnswers) {
            await client.query(
                `INSERT INTO test_answers
                    (
                        attempt_id,
                        question_id,
                        selected_answer,
                        correct_answer,
                        is_correct,
                        question_text,
                        explanation,
                        evidence
                    )
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
                [
                    savedId,
                    answer.question.id,
                    answer.selected,
                    answer.question.correctAnswer,
                    answer.isCorrect,
                    answer.question.prompt,
                    answer.question.explanation,
                    answer.question.evidence
                ]
            );
        }

        await client.query("COMMIT");

        res.status(201).json({
            success: true,
            attemptId: savedId,
            correct,
            total: test.questions.length
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Save test error:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to save test."
        });

    } finally {
        if (client) client.release();
    }
});

// Get user's test history
router.get("/", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT id, test_id, section,
                    correct_answers, total_questions,
                    completed_at
             FROM test_attempts
             WHERE user_id = $1
             ORDER BY completed_at DESC`,
            [req.session.userId]
        );

        res.json({
            success: true,
            attempts: result.rows
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Unable to load history."
        });
    }
});

// Get a specific test and its answers
router.get("/:id", async (req, res) => {
    if (!/^\d{1,18}$/.test(req.params.id)) {
        return res.status(400).json({
            success: false,
            message: "Invalid attempt ID."
        });
    }

    try {
        const attempt = await pool.query(
            `SELECT *
             FROM test_attempts
             WHERE id = $1 AND user_id = $2`,
            [req.params.id, req.session.userId]
        );

        if (attempt.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Test not found."
            });
        }

        const answers = await pool.query(
            `SELECT *
             FROM test_answers
             WHERE attempt_id = $1
             ORDER BY id`,
            [req.params.id]
        );

        res.json({
            success: true,
            attempt: attempt.rows[0],
            answers: answers.rows,
            passage: test.passage
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Unable to load test."
        });
    }
});

module.exports = router;
