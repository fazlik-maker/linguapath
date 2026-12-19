// Global Lingua AI Widget

(() => {

    "use strict";

    const currentPage =
        window.location.pathname
            .split("/")
            .pop();

    // Do not display AI during exams

    const blockedPages = [
        "exam.html",
        "mock-test.html",
        "test-entry.html"
    ];

    if (blockedPages.includes(currentPage)) {
        return;
    }

    if (document.getElementById("linguaAIWidget")) {
        return;
    }

    const sparkleIcon = `
        <svg viewBox="0 0 24 24"
             fill="none"
             stroke="currentColor"
             stroke-width="1.7"
             stroke-linecap="round"
             stroke-linejoin="round">

            <path d="M12 2L14.7 9.3L22 12L14.7 14.7L12 22L9.3 14.7L2 12L9.3 9.3Z"/>

            <path d="M19 2V8M16 5H22"/>

        </svg>
    `;

    const sendIcon = `
        <svg viewBox="0 0 24 24"
             fill="none"
             stroke="currentColor"
             stroke-width="2"
             stroke-linecap="round"
             stroke-linejoin="round">

            <path d="M22 2L7 17"/>

            <path d="M22 2L15 22L7 17L2 9L22 2Z"/>

        </svg>
    `;

    const widget = document.createElement("div");

    widget.id = "linguaAIWidget";
    widget.className = "lingua-ai-widget";

    // Static interface only

    widget.innerHTML = `

        <section
            id="linguaAIPanel"
            class="lingua-ai-panel"
            aria-label="Lingua AI Chat"
            hidden>

            <header class="lingua-ai-header">

                <div class="lingua-ai-avatar">
                    ${sparkleIcon}
                </div>

                <div class="lingua-ai-heading">

                    <h3>Lingua AI</h3>

                    <p>Your personal English tutor</p>

                </div>

                <button
                    id="linguaAIClose"
                    class="lingua-ai-close"
                    type="button"
                    aria-label="Minimize chat">
                    −
                </button>

            </header>

            <div
                id="linguaAIContext"
                class="lingua-ai-context">

                General English assistance

            </div>

            <div
                id="linguaAIMessages"
                class="lingua-ai-messages"
                aria-live="polite">

                <div class="lingua-ai-message assistant">

                    Hi! I'm Lingua AI, your personal English tutor. How can I help you today?

                </div>

            </div>

            <form
                id="linguaAIForm"
                class="lingua-ai-composer">

                <div class="lingua-ai-input-row">

                    <input
                        id="linguaAIInput"
                        class="lingua-ai-input"
                        type="text"
                        placeholder="Ask Lingua AI..."
                        autocomplete="off"
                        maxlength="2000"
                        aria-label="Your message">

                    <button
                        id="linguaAISend"
                        class="lingua-ai-send"
                        type="submit"
                        aria-label="Send message"
                        disabled>

                        ${sendIcon}

                    </button>

                </div>

                <p class="lingua-ai-footer">

                    Lingua AI · Preview

                </p>

            </form>

        </section>

        <button
            id="linguaAIToggle"
            class="lingua-ai-toggle"
            type="button"
            aria-label="Open Lingua AI"
            aria-expanded="false"
            aria-controls="linguaAIPanel">

            ${sparkleIcon}

        </button>

    `;

    document.body.append(widget);

    const get = id =>
        document.getElementById(id);

    const panel = get("linguaAIPanel");

    const toggle = get("linguaAIToggle");

    const input = get("linguaAIInput");

    const send = get("linguaAISend");

    const messages = get("linguaAIMessages");


    // Open and close chat

    function setOpen(open) {

        panel.hidden = !open;

        toggle.setAttribute(
            "aria-expanded",
            String(open)
        );

        toggle.setAttribute(
            "aria-label",
            open
                ? "Close Lingua AI"
                : "Open Lingua AI"
        );

        if (open) {

            input.focus();

        } else {

            toggle.focus();
        }
    }


    toggle.addEventListener("click", () => {

        setOpen(panel.hidden);
    });


    get("linguaAIClose").addEventListener(
        "click",
        () => setOpen(false)
    );


    // Enable sending

    input.addEventListener("input", () => {

        send.disabled =
            input.value.trim() === "";
    });


    // Safe message rendering

    function addMessage(text, role) {

        const message =
            document.createElement("div");

        message.className =
            `lingua-ai-message ${role}`;

        message.textContent = text;

        messages.append(message);

        messages.scrollTop =
            messages.scrollHeight;
    }


    // Temporary preview

    get("linguaAIForm").addEventListener(
        "submit",
        event => {

            event.preventDefault();

            const text = input.value.trim();

            if (!text) return;

            addMessage(text, "user");

            input.value = "";

            send.disabled = true;

            addMessage(

                "Lingua AI is not connected yet. This is a preview of the chat interface.",

                "assistant"

            );
        }
    );


    // Detect current page

    const pageContexts = {

        "dashboard.html": "Learning dashboard",

        "ielts.html": "IELTS Preparation",

        "exam-results.html": "IELTS Exam Analysis",

        "lesson.html": "Daily English Lesson",

        "courses.html": "Daily English Courses"

    };

    get("linguaAIContext").textContent =

        pageContexts[currentPage] ||

        "General English assistance";


    // Public widget interface

    window.LinguaAI = {

        open() {

            setOpen(true);
        },

        close() {

            setOpen(false);
        },

        setContext(label) {

            if (typeof label === "string") {

                get("linguaAIContext").textContent =
                    label;
            }
        }
    };

})();