import {
    ACTIONS,
    STATUS,
    STORAGE_KEY,
    sendMessage,
    formatDuration,
    formatDate
} from "./shared.js";

let activities = [];

const table = document.getElementById("activityTable");
const search = document.getElementById("searchInput");
const message = document.getElementById("message");

function renderSummary() {
    const completed = activities.filter(activity =>
        activity.status === STATUS.COMPLETED
    );

    const stopped = activities.filter(activity =>
        activity.status === STATUS.STOPPED
    );

    const totalSeconds = activities.reduce(
        (total, activity) =>
            total + (activity.actualDurationSeconds ?? 0),
        0
    );

    const finishedCount = completed.length + stopped.length;

    const rate = finishedCount
        ? Math.round(completed.length / finishedCount * 100)
        : 0;

    document.getElementById("totalDuration").textContent =
        formatDuration(totalSeconds);

    document.getElementById("completedSessions").textContent =
        completed.length;

    document.getElementById("stoppedSessions").textContent =
        stopped.length;

    document.getElementById("completionRate").textContent =
        `${rate}%`;
}

function renderActivities() {
    const term = search.value.trim().toLowerCase();

    const filtered = activities
        .filter(activity =>
            activity.focus.toLowerCase().includes(term)
        )
        .sort((a, b) => b.startedAt - a.startedAt);

    table.replaceChildren();

    for (const activity of filtered) {
        const row = document.createElement("tr");

        const values = [
            activity.focus,
            formatDate(activity.startedAt),

            activity.endedAt !== null
                ? formatDate(activity.endedAt)
                : "—",

            formatDuration(activity.plannedDurationSeconds),

            activity.actualDurationSeconds !== null
                ? formatDuration(activity.actualDurationSeconds)
                : "—",

            activity.status
        ];

        for (let index = 0; index < values.length; index++) {
            const cell = document.createElement("td");

            // Avoid rendering user-entered text as HTML.
            cell.textContent = values[index];

            if (index === values.length - 1) {
                cell.className = `status-${activity.status}`;
            }

            row.appendChild(cell);
        }

        table.appendChild(row);
    }

    document.getElementById("emptyMessage").hidden =
        filtered.length > 0;
}

function toIsoDate(value) {
    return value === null
        ? null
        : new Date(value).toISOString();
}

function serializeActivity(activity) {
    return {
        id: activity.id,
        focus: activity.focus,
        status: activity.status,
        startedAt: toIsoDate(activity.startedAt),
        scheduledEndAt: toIsoDate(activity.scheduledEndAt),
        endedAt: toIsoDate(activity.endedAt),
        plannedDurationSeconds: activity.plannedDurationSeconds,
        actualDurationSeconds: activity.actualDurationSeconds
    };
}

function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], {
        type: mimeType
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = filename;

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 1000);
}

function getExportFilename(extension) {
    const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, "-");

    return `focus-activities-${timestamp}.${extension}`;
}

async function exportJson() {
    const state = await sendMessage(ACTIONS.GET_STATE);

    const data = {
        schemaVersion: 1,
        source: "focus-timer",
        exportedAt: new Date().toISOString(),
        activities: state.activities.map(serializeActivity)
    };

    downloadFile(
        JSON.stringify(data, null, 4),
        getExportFilename("json"),
        "application/json;charset=utf-8"
    );
}

function escapeCsv(value) {
    let text = String(value ?? "");

    // Protect spreadsheet applications against
    // CSV formula injection from user-entered descriptions.
    if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(text)) {
        text = "'" + text;
    }

    return `"${text.replaceAll('"', '""')}"`;
}

async function exportCsv() {
    const state = await sendMessage(ACTIONS.GET_STATE);

    const headers = [
        "id",
        "focus",
        "status",
        "startedAt",
        "scheduledEndAt",
        "endedAt",
        "plannedDurationSeconds",
        "actualDurationSeconds"
    ];

    const rows = state.activities
        .map(serializeActivity)
        .map(activity =>
            headers.map(header =>
                escapeCsv(activity[header])
            ).join(",")
        );

    const content = [
        headers.join(","),
        ...rows
    ].join("\r\n");

    // Include a UTF-8 BOM for Excel compatibility.
    downloadFile(
        "\uFEFF" + content,
        getExportFilename("csv"),
        "text/csv;charset=utf-8"
    );
}

async function handleExport(exportFunction) {
    try {
        await exportFunction();

        message.textContent = "Export generated.";
        message.className = "success";
    } catch (error) {
        message.textContent = error.message;
        message.className = "error";
    }
}

function renderState(state) {
    activities = state.activities ?? [];

    renderSummary();
    renderActivities();
}

search.addEventListener("input", renderActivities);

document.getElementById("exportJson")
    .addEventListener("click", () => {
        void handleExport(exportJson);
    });

document.getElementById("exportCsv")
    .addEventListener("click", () => {
        void handleExport(exportCsv);
    });

chrome.storage.onChanged.addListener((changes, area) => {
    if (
        area === "local" &&
        changes[STORAGE_KEY]?.newValue
    ) {
        renderState(changes[STORAGE_KEY].newValue);
    }
});

async function initialize() {
    try {
        const state = await sendMessage(ACTIONS.GET_STATE);

        renderState(state);
    } catch (error) {
        message.textContent = error.message;
        message.className = "error";
    }
}

void initialize();