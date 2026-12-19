
const emailInput = document.getElementById("resultEmail");
const continueButton = document.getElementById("startWithEmail");
const skipButton = document.getElementById("skipEmail");

function startTest() {
    window.location.href = "mock-test.html";
}

continueButton.addEventListener("click", () => {
    const email = emailInput.value.trim();

    if (email && !emailInput.checkValidity()) {
        emailInput.reportValidity();
        return;
    }

    if (email) {
        alert(
            "Email delivery is coming soon. " +
            "Your result will be shown on the website."
        );
    }

    startTest();
});

skipButton.addEventListener("click", startTest);
