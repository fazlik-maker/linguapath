
const form = document.getElementById("loginForm");
const button = document.getElementById("loginButton");
const message = document.getElementById("loginMessage");

const passwordInput = document.getElementById("password");
const showPassword = document.getElementById("showPassword");

showPassword.addEventListener("change", () => {
    passwordInput.type =
        showPassword.checked ? "text" : "password";
});

form.addEventListener("submit", async event => {
    event.preventDefault();

    const email =
        document.getElementById("email").value.trim();

    const password = passwordInput.value;

    button.disabled = true;
    button.textContent = "Logging in...";
    message.textContent = "";

    try {
        const response = await fetch("/api/auth/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                email,
                password
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            message.textContent =
                data.message || "Login failed.";

            message.className = "error";
            return;
        }

        window.location.href = "dashboard.html";

    } catch (error) {
        message.textContent =
            "Unable to connect to the server.";

        message.className = "error";

    } finally {
        button.disabled = false;
        button.textContent = "Log In →";
    }
});
