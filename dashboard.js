
const content = document.getElementById("dashboardContent");
const statusElement = document.getElementById("dashboardStatus");
const logoutButton = document.getElementById("logoutButton");

async function loadDashboard() {
    try {
        const response = await fetch("/api/auth/me", {
            cache: "no-store"
        });

        if (response.status === 401) {
            window.location.replace("login.html");
            return;
        }

        if (!response.ok) {
            throw new Error("Unable to load account");
        }

        const data = await response.json();

        document.getElementById("userName").textContent =
            data.user.full_name;

        document.getElementById("userEmail").textContent =
            data.user.email;

        content.hidden = false;
        statusElement.hidden = true;

        loadTestHistory();
        setupPendingTest();
    } catch (error) {
        statusElement.textContent =
            "Unable to load your account. Check your server.";
    }
}

logoutButton.addEventListener("click", async () => {
    try {
        const response = await fetch("/api/auth/logout", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({})
        });

        if (!response.ok) {
            throw new Error("Logout failed");
        }

        window.location.replace("login.html");

    } catch (error) {
        alert("Unable to log out.");
    }
});

window.addEventListener("pageshow", loadDashboard);

async function loadTestHistory() {
    const container = document.getElementById("testHistory");
    const count = document.getElementById("historyCount");

    try {
        const response = await fetch("/api/attempts", {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error("Unable to load history.");
        }

        const data = await response.json();

        container.replaceChildren();

        count.textContent = `${data.attempts.length} tests`;

        if (data.attempts.length === 0) {
            container.textContent =
                "No completed tests yet. Start your first IELTS practice!";
            return;
        }

        data.attempts.forEach(attempt => {
            const item = document.createElement("a");

            item.className = "history-item";

            item.href =
                "analysis.html?attempt=" +
                encodeURIComponent(attempt.id);

            const info = document.createElement("div");

            const heading = document.createElement("h3");

            heading.textContent =
                "IELTS Academic — " +
                attempt.section.charAt(0).toUpperCase() +
                attempt.section.slice(1) +
                " Demo";

            const date = document.createElement("p");

            date.textContent = new Date(
                attempt.completed_at
            ).toLocaleString();

            info.append(heading, date);

            const score = document.createElement("div");

            score.className = "history-score";

            const percentage = Math.round(
                attempt.correct_answers /
                attempt.total_questions * 100
            );

            score.textContent = percentage + "%";

            const details = document.createElement("small");

            details.textContent =
                `${attempt.correct_answers}/${attempt.total_questions} correct`;

            score.appendChild(details);
            item.append(info, score);

            container.appendChild(item);
        });

    } catch (error) {
        container.textContent =
            "Unable to load test history.";

        console.error(error);
    }
}

function setupPendingTest() {
    const pending = LinguaTestSync.getPending();

    const card = document.getElementById("pendingTestCard");
    const button = document.getElementById("savePendingTest");
    const message = document.getElementById("pendingMessage");

    card.hidden = !pending;

    if (!pending) return;

    button.onclick = async () => {
        if (!confirm(
            "Confirm that this is your own test attempt."
        )) return;

        button.disabled = true;
        message.textContent = "Saving your result...";

        try {
            await LinguaTestSync.saveResult(pending);

            card.hidden = true;

            await loadTestHistory();

        } catch (error) {
            message.textContent = error.message;
        } finally {
            button.disabled = false;
        }
    };
}
