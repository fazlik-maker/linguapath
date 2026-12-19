const catalog = document.getElementById("examCatalog");

const catalogStatus =
    document.getElementById("catalogStatus");

const sectionTitle =
    document.getElementById("sectionTitle");

const testCount =
    document.getElementById("testCount");

const tabs =
    document.querySelectorAll(".exam-tabs .tab");

let mockTests = [];

let activeSection = "full";

let catalogState = "loading";

const sectionNames = {
    full: "Full Mock",
    reading: "Reading",
    listening: "Listening",
    writing: "Writing",
    speaking: "Speaking"
};


// Create safe HTML elements

function createElement(tag, className, text) {

    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text !== undefined) {
        element.textContent = text;
    }

    return element;
}


// Load published exams

async function loadMockTests() {

    try {

        const response = await fetch(
            "/api/mock-tests",
            {
                cache: "no-store"
            }
        );

        const data = await response.json();

        if (
            !response.ok ||
            !data.success ||
            !Array.isArray(data.mock_tests)
        ) {
            throw new Error("Unable to load exams");
        }

        mockTests = data.mock_tests;

        catalogState = "ready";

    } catch (error) {

        console.error("IELTS catalog error:", error);

        catalogState = "error";
    }

    renderCatalog();
}


// Create an exam card

function createExamCard(mock, section) {

    const isFullMock = activeSection === "full";

    const isFree =
        !isFullMock &&
        mock.mock_number === 1 &&
        ["reading", "listening"].includes(
            activeSection
        );

    const card = createElement(
        "article",
        "exam-card"
    );

    const header = createElement(
        "div",
        "card-header"
    );

    const type = createElement(
        "span",
        "exam-type",
        mock.exam_type === "academic"
            ? "Academic"
            : "General Training"
    );

    const access = createElement(
        "span",
        isFree
            ? "access-label free"
            : "access-label",
        isFree ? "FREE" : "PREMIUM"
    );

    header.append(type, access);

    const title = createElement(
        "h3",
        "",
        `${sectionNames[activeSection]} Test ${mock.mock_number}`
    );

    const meta = createElement(
        "p",
        "exam-meta"
    );

    if (isFullMock) {

        meta.textContent =
            "Reading · Listening · Writing · Speaking";

    } else {

        meta.textContent =
            `${section.duration_minutes} minutes`;
    }

    const button = createElement(
        "button",
        "start-button",
        "Start Test"
    );

    // Exam interface will be connected next

    button.type = "button";

const selectedSection = activeSection;

button.disabled =
    selectedSection !== "reading";

if (button.disabled) {

    button.title =
        "This exam interface is coming soon";

} else {

    button.addEventListener("click", () => {

        window.location.href =
            `exam.html?mock=${mock.mock_number}` +
            `&section=${selectedSection}`;

    });
}

    card.append(
        header,
        title,
        meta,
        button
    );

    return card;
}


// Render selected exam section

function renderCatalog() {

    catalog.replaceChildren();

    sectionTitle.textContent =
        `${sectionNames[activeSection]} Tests`;

    testCount.textContent = "";

    if (catalogState === "loading") {

        catalogStatus.hidden = false;

        catalogStatus.textContent =
            "Loading tests...";

        return;
    }

    if (catalogState === "error") {

        catalogStatus.hidden = false;

        catalogStatus.textContent =
            "Unable to load tests. Please refresh the page.";

        return;
    }

    let count = 0;

    for (const mock of mockTests) {

        if (activeSection === "full") {

            if (!mock.full_mock_available) {
                continue;
            }

            catalog.append(
                createExamCard(mock, null)
            );

            count++;

        } else {

            const section = mock.sections.find(
                item => item.section === activeSection
            );

            if (!section) {
                continue;
            }

            catalog.append(
                createExamCard(mock, section)
            );

            count++;
        }
    }

    testCount.textContent =
        `${count} ${count === 1 ? "test" : "tests"}`;

    catalogStatus.hidden = count > 0;

    if (count === 0) {

        catalogStatus.textContent =
            "No tests available yet. New materials will appear here.";
    }
}


// Switch exam categories

tabs.forEach(tab => {

    tab.addEventListener("click", () => {

        activeSection = tab.dataset.section;

        tabs.forEach(item => {

            const selected = item === tab;

            item.classList.toggle(
                "active",
                selected
            );

            item.setAttribute(
                "aria-pressed",
                String(selected)
            );

        });

        renderCatalog();
    });
});


// Initialize catalog

loadMockTests();