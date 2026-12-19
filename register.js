
const form = document.getElementById("registerForm");
const button = document.getElementById("registerButton");
const message = document.getElementById("registerMessage");

const passwordInput = document.getElementById("password");
const confirmPasswordInput =
    document.getElementById("confirmPassword");

const showPassword = document.getElementById("showPassword");

showPassword.addEventListener("change", () => {
    const type = showPassword.checked ? "text" : "password";

    passwordInput.type = type;
    confirmPasswordInput.type = type;
});

function showMessage(text, type) {
    message.textContent = text;
    message.className = type;
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const fullName =
        document.getElementById("fullName").value.trim();

    const email =
        document.getElementById("email").value.trim();

    const password = passwordInput.value;
    const confirmPassword = confirmPasswordInput.value;

    if (password !== confirmPassword) {
        showMessage("Passwords do not match.", "error");
        return;
    }

    if (password.length < 12) {
        showMessage(
            "Password must contain at least 12 characters.",
            "error"
        );
        return;
    }

    button.disabled = true;
    button.textContent = "Creating account...";
    message.textContent = "";

    let registered = false;

    try {
        const response = await fetch("/api/auth/register", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                fullName,
                email,
                password
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            showMessage(
                data.message || "Registration failed.",
                "error"
            );
            return;
        }

        registered = true;

        showMessage(
            "Account created successfully! Redirecting to login...",
            "success"
        );

        form.reset();

        passwordInput.type = "password";
        confirmPasswordInput.type = "password";

        button.textContent = "Account Created ✓";
setTimeout(() => {
    window.location.href = "login.html";
}, 1500);
    } catch (error) {
        showMessage(
            "Unable to complete registration. Check your server.",
            "error"
        );
    } finally {
        if (!registered) {
            button.disabled = false;
            button.textContent = "Create Free Account →";
        }
    }
});
