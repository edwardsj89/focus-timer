import {
    ACTIONS,
    DEFAULT_SETTINGS,
    sendMessage,
    validateSettings
} from "./shared.js";

const form = document.getElementById("settingsForm");
const message = document.getElementById("message");
const resetButton = document.getElementById("resetButton");

const fields = {
    minMinutes: document.getElementById("minMinutes"),
    maxMinutes: document.getElementById("maxMinutes"),
    defaultMinutes: document.getElementById("defaultMinutes"),
    notificationsEnabled:
        document.getElementById("notificationsEnabled")
};

function populateFields(settings) {
    fields.minMinutes.value = settings.minMinutes;
    fields.maxMinutes.value = settings.maxMinutes;
    fields.defaultMinutes.value = settings.defaultMinutes;

    fields.notificationsEnabled.checked =
        settings.notificationsEnabled;
}

function showMessage(text, isError = false) {
    message.textContent = text;
    message.className = isError ? "error" : "success";
}

async function initialize() {
    try {
        const state = await sendMessage(ACTIONS.GET_STATE);

        populateFields(state.settings);
    } catch (error) {
        showMessage(error.message, true);
    }
}

form.addEventListener("submit", async event => {
    event.preventDefault();

    try {
        const settings = validateSettings({
            minMinutes: Number(fields.minMinutes.value),
            maxMinutes: Number(fields.maxMinutes.value),
            defaultMinutes: Number(fields.defaultMinutes.value),
            notificationsEnabled:
                fields.notificationsEnabled.checked
        });

        await sendMessage(
            ACTIONS.SAVE_SETTINGS,
            settings
        );

        showMessage("Settings saved successfully.");
    } catch (error) {
        showMessage(error.message, true);
    }
});

resetButton.addEventListener("click", () => {
    populateFields(DEFAULT_SETTINGS);

    showMessage(
        "Defaults restored. Click Save settings to apply."
    );
});

void initialize();