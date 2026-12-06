"use strict";


/* =========================================================
   ALERT
   ========================================================= */

function showErrorAlert(response) {
    $("#error-alert").prop("hidden", false);
    $("#span-error-alert").text(response);

    $("#error-alert").fadeTo(5000, 0.33, function () {
        $(this).prop("hidden", true);
    });
}

function showInfoAlert(response) {
    $("#info-alert").prop("hidden", false);
    $("#span-info-alert").text(response);

    $("#info-alert").fadeTo(5000, 0.33, function () {
        $(this).prop("hidden", true);
    });
}


/* =========================================================
   STATE
   ========================================================= */

const DashboardData = {
    main_league_series: [],
    selectedSeriesId: null,
    main_league_rankings: [],
    other_leagues_rankings: [],
    reminders: []
};

const RankingState = {
    rows: [],
    loading: false
};


/* =========================================================
   UTILITIES
   ========================================================= */

function getCsrfToken() {
    return Cookies.get("csrftoken");
}


function parseResponse(response) {

    if (typeof response !== "string") {
        return response;
    }

    const value = response.trim();

    if (value.toLowerCase().startsWith("error")) {
        throw new Error(value);
    }

    try {
        return JSON.parse(value);
    } catch {
        throw new Error("Risposta JSON non valida.");
    }
}


function selectedCompetitionId() {

    const select = document.getElementById("select_comp");
    const option = select?.selectedOptions[0];

    return option?.dataset.id || option?.value ||
        document.getElementById("main_league")?.value;
}


function selectedSeriesId() {

    const select = document.getElementById("select_series");
    const option = select?.selectedOptions[0];

    return option?.dataset.id || option?.value ||
        document.getElementById("my_main_league_series")?.value;
}


function toNumber(value) {

    if (value === null || value === undefined || value === "") {
        return null;
    }

    const number = Number(
        String(value).trim().replace(",", ".")
    );

    return Number.isFinite(number) ? number : null;
}


function formatRankingValue(value, decimals = 0) {

    const number = toNumber(value);

    if (number === null) {
        return "—";
    }

    return new Intl.NumberFormat("it-IT", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
    }).format(number);
}


/* =========================================================
   SERIES SELECTOR
   ========================================================= */

function fillSeries(competitionId, preferredSeriesId = null) {

    const seriesSelect =
        document.getElementById("select_series");

    // const token = getCsrfToken();

    try {

        // const response = await $.ajax({
        //     url: "/l4m/getSeriesByCompetition/",
        //     type: "POST",
        //     data: {
        //         c_id: competitionId,
        //         csrfmiddlewaretoken: token
        //     }
        // });

        // const series = parseResponse(response);

        const series = DashboardData.main_league_series.filter(
            item => String(item.competition_id) === String(competitionId)
        );

        seriesSelect.replaceChildren();

        series.forEach(item => {

            const id = Array.isArray(item) ? item[0] : item.id;
            const name = Array.isArray(item) ? item[1] : item.name;

            const option = document.createElement("option");

            option.value = String(id);
            option.dataset.id = String(id);
            option.textContent = name;

            seriesSelect.appendChild(option);
        });

        if (!series.length) {
            renderSeriesSwitch();
            return;
        }

        // Mantiene la serie iniziale dell'utente, se disponibile.
        const preferred = seriesSelect.querySelector(
            `option[data-id="${preferredSeriesId}"]`
        );

        if (preferred) {
            preferred.selected = true;
        } else {
            seriesSelect.selectedIndex = 0;
        }

        renderSeriesSwitch();

    } catch (error) {

        console.error("Errore caricamento serie:", error);

        throw error;
    }
}


function renderSeriesSwitch() {

    const container =
        document.getElementById("rankingSeriesSwitch");

    const select =
        document.getElementById("select_series");

    container.replaceChildren();

    Array.from(select.options).forEach(option => {

        const button = document.createElement("button");

        button.type = "button";
        button.className = "ranking-series-btn";
        button.dataset.seriesId = option.dataset.id;
        button.textContent = option.textContent;

        button.classList.toggle(
            "active",
            option.selected
        );

        button.setAttribute(
            "aria-pressed",
            option.selected ? "true" : "false"
        );

        container.appendChild(button);
    });
}


/* =========================================================
   RANKING API
   ========================================================= */

function loadRanking() {

    const button =
        document.getElementById("view_live_btn");

    const container =
        document.getElementById("rankingList");

    const token = getCsrfToken();

    setRankingLoading(true);
    hideRankingError();

    button.disabled = true;

    try {

        // const response = await $.ajax({
        //     url: "/l4m/retrieveRankingInfo/",
        //     type: "POST",

        //     data: {
        //         c_id: selectedCompetitionId(),
        //         s_id: selectedSeriesId(),
        //         day: $("#day").val(),
        //         csrfmiddlewaretoken: token
        //     }
        // });

        // const data = parseResponse(response);

        const data = DashboardData.main_league_rankings.find(
            item => String(item.series_id) === String(selectedSeriesId())
        );

        if (!data) {
            throw new Error("Nessuna classifica disponibile.");
        }

        if (!Array.isArray(data.lines)) {
            throw new Error("Formato classifica non valido.");
        }

        RankingState.rows =
            Array.isArray(data.lines) ? data.lines : [];

        renderRanking(RankingState.rows);

    } catch (error) {

        console.error("Errore caricamento classifica:", error);

        container.replaceChildren();

        showRankingError(
            "Non è stato possibile caricare la classifica."
        );

    } finally {

        setRankingLoading(false);
        button.disabled = false;
    }
}


/* =========================================================
   NORMALIZE DATATABLE RESPONSE
   ========================================================= */

/*
 * Manteniamo il formato attuale delle righe:
 *
 * [ Squadra, Punti, FantaPunti, PG, V, N, P, GF, GS, DR ]
 *
 * Supportiamo anche oggetti con proprietà equivalenti.
 */

function getObjectField(row, aliases) {

    const keys = Object.keys(row);

    for (const alias of aliases) {

        const normalizedAlias =
            alias.toLowerCase().replace(/[^a-z0-9]/g, "");

        const key = keys.find(k =>
            k.toLowerCase().replace(/[^a-z0-9]/g, "") ===
            normalizedAlias
        );

        if (key !== undefined) {
            return row[key];
        }
    }

    return null;
}


function normalizeRankingRow(row) {

    if (Array.isArray(row)) {

        return {
            team: row[0],
            points: row[1],
            fp: row[2],
            pg: row[3],
            wins: row[4],
            draws: row[5],
            losses: row[6],
            gf: row[7],
            gs: row[8],
            dr: row[9]
        };
    }

    return {
        team: getObjectField(row, [
            "team", "team_name", "name", "squadra", "Team__Name"
        ]),

        points: getObjectField(row, [
            "points", "punti", "pt", "score"
        ]),

        fp: getObjectField(row, [
            "fp", "fantapunti", "fantapoint", "fanta_points"
        ]),

        pg: getObjectField(row, ["pg", "played"]),
        wins: getObjectField(row, ["wins", "vittorie", "v"]),
        draws: getObjectField(row, ["draws", "pareggi", "n"]),
        losses: getObjectField(row, ["losses", "sconfitte", "p"]),
        gf: getObjectField(row, ["gf", "goals_for"]),
        gs: getObjectField(row, ["gs", "goals_against"]),
        dr: getObjectField(row, ["dr", "difference", "goal_difference"])
    };
}


/*
 * Il vecchio endpoint potrebbe restituire la prima colonna
 * come HTML, ad esempio un link alla squadra.
 *
 * Ricaviamo il testo e, se presente, conserviamo il link
 * soltanto quando punta allo stesso dominio.
 */

function parseTeamCell(rawValue) {

    const value = String(rawValue ?? "");

    if (!value.includes("<")) {
        return {
            name: value.trim(),
            url: null
        };
    }

    const doc = new DOMParser().parseFromString(
        value,
        "text/html"
    );

    const anchor = doc.querySelector("a[href]");

    let url = null;

    if (anchor) {

        try {
            const parsedUrl = new URL(
                anchor.getAttribute("href"),
                window.location.origin
            );

            if (parsedUrl.origin === window.location.origin) {
                url = parsedUrl.pathname +
                    parsedUrl.search +
                    parsedUrl.hash;
            }

        } catch {
            // Link non valido: mostriamo soltanto il nome.
        }
    }

    return {
        name: doc.body.textContent.trim(),
        url
    };
}


/* =========================================================
   RENDER RANKING
   ========================================================= */

function renderRanking(rawRows) {

    const container =
        document.getElementById("rankingList");

    const empty =
        document.getElementById("rankingEmpty");

    const count =
        document.getElementById("rankingCount");

    container.replaceChildren();

    const rows = rawRows.map(normalizeRankingRow);

    rows.sort((a, b) => {

        const pointsDifference =
            (toNumber(b.points) ?? 0) -
            (toNumber(a.points) ?? 0);

        if (pointsDifference !== 0) {
            return pointsDifference;
        }

        return (
            (toNumber(b.fp) ?? 0) -
            (toNumber(a.fp) ?? 0)
        );
    });


    if (!rows.length) {

        empty.hidden = false;
        count.textContent = "0 squadre";

        return;
    }

    empty.hidden = true;

    count.textContent =
        `${rows.length} squadre · Classifica aggiornata`;


    const fragment = document.createDocumentFragment();

    rows.forEach((team, index) => {

        const rank = index + 1;

        const parsedTeam = parseTeamCell(team.team);

        const row = document.createElement("article");

        row.className = "ranking-row";

        if (rank <= 3) {
            row.classList.add(`is-top-${rank}`);
        }


        // POSIZIONE

        const rankElement =
            document.createElement("div");

        rankElement.className = "ranking-rank";
        rankElement.textContent = rank;


        // SQUADRA

        const teamElement =
            document.createElement("div");

        teamElement.className = "ranking-team";

        const teamName =
            document.createElement("span");

        teamName.className = "ranking-team-name";
        teamName.textContent = parsedTeam.name || "Squadra";

        if (parsedTeam.url) {

            const link = document.createElement("a");

            link.href = parsedTeam.url;
            link.appendChild(teamName);

            teamElement.appendChild(link);

        } else {

            teamElement.appendChild(teamName);
        }


        // PUNTI

        const pointsElement =
            document.createElement("div");

        pointsElement.className = "ranking-points";

        pointsElement.textContent =
            formatRankingValue(team.points);


        // STATISTICHE

        const statsElement =
            document.createElement("div");

        statsElement.className = "ranking-stats";

        const stats = [
            ["FP", team.fp, 1],
            ["PG", team.pg, 0],
            ["V", team.wins, 0],
            ["N", team.draws, 0],
            ["P", team.losses, 0],
            ["GF", team.gf, 0],
            ["GS", team.gs, 0],
            ["DR", team.dr, 0]
        ];

        stats.forEach(([label, value, decimals]) => {

            const stat = document.createElement("div");

            stat.className = "ranking-stat";
            stat.dataset.label = label;

            const small = document.createElement("small");
            small.textContent = label;

            const strong = document.createElement("strong");
            strong.textContent =
                formatRankingValue(value, decimals);

            stat.append(small, strong);

            statsElement.appendChild(stat);
        });


        row.append(
            rankElement,
            teamElement,
            pointsElement,
            statsElement
        );

        fragment.appendChild(row);
    });

    container.appendChild(fragment);
}


/* =========================================================
   UI HELPERS
   ========================================================= */

function setRankingLoading(loading) {

    RankingState.loading = loading;

    document.getElementById("rankingLoading").hidden =
        !loading;

    document.getElementById("rankingList").style.opacity =
        loading ? ".45" : "1";
}


function showRankingError(message) {

    document.getElementById(
        "rankingErrorMessage"
    ).textContent = message;

    document.getElementById(
        "rankingError"
    ).hidden = false;
}


function hideRankingError() {

    document.getElementById(
        "rankingError"
    ).hidden = true;
}


/* =========================================================
   EVENTS
   ========================================================= */

function bindRankingEvents() {

    // document.getElementById("select_comp").addEventListener("change", async function () {

        // try {

        //     fillSeries(
        //         selectedCompetitionId()
        //     );

        //     // await loadRanking();

        // } catch (error) {

        //     showRankingError(
        //         "Impossibile caricare le serie della competizione."
        //     );
        // }
    // });


    // Cambio serie.
    const container =
        document.getElementById("rankingSeriesSwitch");

    container.addEventListener("click", async (event) => {

    const button = event.target.closest(".ranking-series-btn");

    // Ignora click fuori dai pulsanti
    if (!button || !container.contains(button)) {
        return;
    }

    const seriesId = button.dataset.seriesId;

    const select =
        document.getElementById("select_series");

    const option = Array.from(select.options).find(
        item => item.dataset.id === seriesId
    );

    if (!option) {
        return;
    }

    option.selected = true;

    renderSeriesSwitch();

    loadRanking();
    });


    // Aggiornamento manuale.
    document.getElementById("view_live_btn").addEventListener("click", loadRanking);
}


/* =========================================================
   INIT
   ========================================================= */

function loadInitialData() {
    const dashboardData = JSON.parse(document.getElementById("dashboard_data").textContent);

    DashboardData.main_league_series = dashboardData.main_league_series || [];
    DashboardData.selectedSeriesId = selectedSeriesId();
    DashboardData.main_league_rankings = dashboardData.main_league_rankings || [];
    DashboardData.other_leagues_rankings = dashboardData.other_leagues_rankings || [];
    DashboardData.reminders = dashboardData.reminders || [];
}

document.addEventListener("DOMContentLoaded", async () => {

    loadInitialData();

    bindRankingEvents();

    try {

        fillSeries(
            selectedCompetitionId(),
            document.getElementById("my_main_league_series").value
        );

        loadRanking();

    } catch (error) {

        showRankingError(
            "Impossibile inizializzare la classifica."
        );
    }

});