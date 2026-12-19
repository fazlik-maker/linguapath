
(function () {
    const consentKey = "linguapath-analytics-consent";

    function showConsent() {
        if (document.getElementById("analyticsConsent")) {
            return;
        }

        const banner = document.createElement("div");

        banner.id = "analyticsConsent";
        banner.className = "analytics-consent";

        banner.innerHTML = `
            <div class="consent-info">
                <h3>Your Privacy Matters</h3>

                <p>
                    We use optional analytics to understand
                    how visitors use LinguaPath and improve
                    our learning platform.
                </p>

                <p>
                    Analytics are not required to use the site.
                </p>
            </div>

            <div class="consent-actions">
                <button id="declineAnalytics">
                    Decline
                </button>

                <button id="acceptAnalytics">
                    Accept Analytics
                </button>
            </div>
        `;

        document.body.appendChild(banner);

        document.getElementById("acceptAnalytics")
            .addEventListener("click", () => {
                const alreadyAccepted =
                    LinguaAnalytics.hasConsent();

                LinguaAnalytics.accept();
                banner.remove();

                if (!alreadyAccepted) {
                    LinguaAnalytics.track("page_view");
                }
            });

        document.getElementById("declineAnalytics")
            .addEventListener("click", () => {
                LinguaAnalytics.decline();
                banner.remove();
            });
    }

    const settingsButton = document.createElement("button");

    settingsButton.textContent = "Privacy Settings";
    settingsButton.className = "privacy-settings-button";

    settingsButton.addEventListener("click", showConsent);

    document.body.appendChild(settingsButton);

    if (!localStorage.getItem(consentKey)) {
        showConsent();
    }
})();
