
const result = JSON.parse(
    localStorage.getItem("linguapath-latest-result") || "null"
);

if (!result) {
    window.location.replace("mock-test.html");
} else {
    document.getElementById("resultPercentage").textContent =
        result.percentage + "%";

    document.getElementById("resultCorrect").textContent =
        `${result.correct} out of ${result.total} correct answers`;

    document.getElementById("openAnalysis").addEventListener(
        "click",
        () => {
            window.location.href =
                "analysis.html?section=reading";
        }
    );
}
