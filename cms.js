
const express = require("express");
const pool = require("../db");

const router = express.Router();

const levels = ["A1", "A2", "B1", "B2", "C1", "C2"];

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
        console.error("CMS authorization error:", error.message);

        res.status(500).json({
            success: false,
            message: "Server error."
        });
    }
});


// Get all lessons

router.get("/lessons", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                l.*,

                (
                    SELECT COUNT(*)
                    FROM lesson_vocabulary v
                    WHERE v.lesson_id = l.id
                ) AS vocabulary_count,

                (
                    SELECT COUNT(*)
                    FROM lesson_questions q
                    WHERE q.lesson_id = l.id
                ) AS question_count

            FROM lessons l

            ORDER BY
                l.level,
                l.position,
                l.id
        `);

        res.json({
            success: true,
            lessons: result.rows
        });

    } catch (error) {
        console.error("Load lessons error:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to load lessons."
        });
    }
});


// Create a new lesson

router.post("/lessons", async (req, res) => {
    try {
        const body = req.body || {};

        const title = String(body.title || "").trim();
        const slug = String(body.slug || "").trim().toLowerCase();
        const level = String(body.level || "").trim().toUpperCase();
        const description = String(body.description || "").trim();

        const position = Number(body.position ?? 1);
        const isPremium = body.is_premium === true;

        if (!title || title.length > 255) {
            return res.status(400).json({
                success: false,
                message: "Invalid lesson title."
            });
        }

        if (
            !slug ||
            slug.length > 150 ||
            !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid lesson slug."
            });
        }

        if (!levels.includes(level)) {
            return res.status(400).json({
                success: false,
                message: "Invalid English level."
            });
        }

        if (
            !Number.isInteger(position) ||
            position < 1 ||
            position > 10000
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid lesson position."
            });
        }

        if (description.length > 10000) {
            return res.status(400).json({
                success: false,
                message: "Description is too long."
            });
        }

        const result = await pool.query(`
            INSERT INTO lessons (
                slug,
                level,
                title,
                description,
                position,
                is_premium,
                status
            )

            VALUES (
                $1, $2, $3, $4, $5, $6, 'draft'
            )

            RETURNING *
        `, [
            slug,
            level,
            title,
            description,
            position,
            isPremium
        ]);

        res.status(201).json({
            success: true,
            message: "Lesson created successfully.",
            lesson: result.rows[0]
        });

    } catch (error) {

        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "A lesson with this slug already exists."
            });
        }

        console.error("Create lesson error:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to create lesson."
        });
    }
});

module.exports = router;
