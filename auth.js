
const express = require("express");
const bcrypt = require("bcrypt");
const rateLimit = require("express-rate-limit");
const pool = require("../db");

const router = express.Router();

const registerLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: {
        success: false,
        message: "Too many attempts. Try again later."
    }
});

router.post("/register", registerLimiter, async (req, res) => {
    try {
        const { fullName, email, password } = req.body || {};

        if (
            typeof fullName !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Please fill in all fields."
            });
        }

        const cleanName = fullName.trim();
        const cleanEmail = email.trim().toLowerCase();

        if (cleanName.length < 2 || cleanName.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Name must contain 2–100 characters."
            });
        }

        if (
            cleanEmail.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid email address."
            });
        }

        if (
            password.length < 12 ||
            Buffer.byteLength(password, "utf8") > 72
        ) {
            return res.status(400).json({
                success: false,
                message: "Use at least 12 characters and no more than 72 bytes."
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const result = await pool.query(
            `INSERT INTO users
                (full_name, email, password_hash)
             VALUES ($1, $2, $3)
             RETURNING id, full_name, email, created_at`,
            [cleanName, cleanEmail, passwordHash]
        );

        return res.status(201).json({
            success: true,
            message: "Account created successfully!",
            user: result.rows[0]
        });

    } catch (error) {
        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "Unable to register with this email."
            });
        }

        console.error("Registration error:", error.code);

        return res.status(500).json({
            success: false,
            message: "Server error. Please try again."
        });
    }
});

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: {
        success: false,
        message: "Too many login attempts. Try again later."
    }
});

router.post("/login", loginLimiter, async (req, res) => {
    try {
        const { email, password } = req.body || {};

        if (!req.is("application/json")) {
            return res.status(415).json({
                success: false,
                message: "JSON request required."
            });
        }

        if (
            typeof email !== "string" ||
            typeof password !== "string" ||
            email.length > 254 ||
            Buffer.byteLength(password, "utf8") > 72
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        const cleanEmail = email.trim().toLowerCase();

        const result = await pool.query(
            `SELECT id, full_name, email,
                    password_hash, role
             FROM users
             WHERE email = $1`,
            [cleanEmail]
        );

        const user = result.rows[0];

        if (!user || !(await bcrypt.compare(
            password, user.password_hash
        ))) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        await pool.query(
            "UPDATE users SET last_login = NOW() WHERE id = $1",
            [user.id]
        );

        req.session.regenerate(error => {
            if (error) {
                return res.status(500).json({
                    success: false,
                    message: "Session error."
                });
            }

            req.session.userId = user.id;

            req.session.save(error => {
                if (error) {
                    return res.status(500).json({
                        success: false,
                        message: "Unable to save session."
                    });
                }

                res.json({
                    success: true,
                    message: "Login successful!"
                });
            });
        });

    } catch (error) {
        console.error("Login error:", error.message);

        res.status(500).json({
            success: false,
            message: "Server error."
        });
    }
});

router.get("/me", async (req, res) => {
    res.set("Cache-Control", "no-store");

    if (!req.session.userId) {
        return res.status(401).json({
            success: false,
            message: "Not logged in."
        });
    }

    try {
        const result = await pool.query(
            `SELECT id, full_name, email, role, created_at
             FROM users
             WHERE id = $1`,
            [req.session.userId]
        );

        if (!result.rows[0]) {
            return res.status(401).json({
                success: false
            });
        }

        res.json({
            success: true,
            user: result.rows[0]
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Server error."
        });
    }
});

router.post("/logout", (req, res) => {
    if (!req.is("application/json")) {
        return res.status(415).json({
            success: false
        });
    }

    req.session.destroy(error => {
        if (error) {
            return res.status(500).json({
                success: false,
                message: "Logout failed."
            });
        }

        res.clearCookie("linguapath.sid", {
            path: "/",
            httpOnly: true,
            sameSite: "lax",
            secure: false
        });

        res.json({
            success: true,
            message: "Logged out."
        });
    });
});

module.exports = router;
