const authLinks = document.querySelectorAll("[data-auth-state]");
const homeCtas = document.querySelectorAll("[data-home-cta]");
const profileMenu = document.querySelector("[data-profile-menu]");
const editorPreviewLink = document.querySelector(
    '.home-page .nav-links > a[href="editor.html"]'
);
const authPage = ["login.html", "register.html"].includes(
    window.location.pathname.split("/").pop().toLowerCase()
);

let profileButton;
let profileDropdown;

function createProfileLink(href, label) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = label;
    return link;
}

function closeProfileDropdown(returnFocus = false) {
    if (!profileDropdown || profileDropdown.hidden) return;
    profileDropdown.hidden = true;
    profileButton.setAttribute("aria-expanded", "false");
    if (returnFocus) profileButton.focus();
}

function renderProfileMenu(session) {
    const nameParts = session.fullName.trim().split(/\s+/).filter(Boolean);
    const initials = nameParts.slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase();
    const firstName = session.firstName.trim() || nameParts[0];

    profileButton = document.createElement("button");
    profileButton.type = "button";
    profileButton.className = "profile-trigger";
    profileButton.setAttribute("aria-label", `Account menu for ${session.fullName}`);
    profileButton.setAttribute("aria-haspopup", "true");
    profileButton.setAttribute("aria-expanded", "false");
    profileButton.setAttribute("aria-controls", "profile-dropdown");

    const avatar = document.createElement("span");
    avatar.className = "account-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = initials;

    const name = document.createElement("span");
    name.className = "profile-first-name";
    name.textContent = firstName;

    const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chevron.classList.add("profile-chevron");
    chevron.setAttribute("viewBox", "0 0 16 16");
    chevron.setAttribute("aria-hidden", "true");
    chevron.setAttribute("focusable", "false");
    const chevronPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    chevronPath.setAttribute("d", "m4 6 4 4 4-4");
    chevronPath.setAttribute("fill", "none");
    chevronPath.setAttribute("stroke", "currentColor");
    chevronPath.setAttribute("stroke-linecap", "round");
    chevronPath.setAttribute("stroke-linejoin", "round");
    chevronPath.setAttribute("stroke-width", "1.5");
    chevron.appendChild(chevronPath);

    profileButton.append(avatar, name, chevron);

    profileDropdown = document.createElement("div");
    profileDropdown.id = "profile-dropdown";
    profileDropdown.className = "profile-dropdown";
    profileDropdown.hidden = true;
    profileDropdown.setAttribute("role", "group");
    profileDropdown.setAttribute("aria-label", "Profile options");

    const identity = document.createElement("div");
    identity.className = "profile-identity";
    const fullName = document.createElement("p");
    fullName.className = "profile-full-name";
    fullName.textContent = session.fullName;
    const username = document.createElement("p");
    username.className = "profile-username";
    username.textContent = `@${session.username}`;
    identity.append(fullName, username);

    const links = document.createElement("div");
    links.className = "profile-dropdown-links";
    links.append(
        createProfileLink("portfolio.html?preview=1", "My Portfolio"),
        createProfileLink("editor.html", "Edit Portfolio")
    );

    const divider = document.createElement("div");
    divider.className = "profile-divider";
    divider.setAttribute("aria-hidden", "true");

    const signOutLink = createProfileLink("#", "Sign Out");
    signOutLink.addEventListener("click", async (event) => {
        event.preventDefault();
        if (signOutLink.getAttribute("aria-disabled") === "true") return;
        signOutLink.setAttribute("aria-disabled", "true");

        try {
            await api("/logout", "POST", {});
            window.location.replace("index.html");
        } catch (error) {
            signOutLink.removeAttribute("aria-disabled");
            if (error.status === 401) {
                window.location.replace("index.html");
                return;
            }
            console.error("Unable to sign out:", error);
            window.alert("Unable to sign out. Please try again.");
        }
    });

    profileDropdown.append(identity, links, divider, signOutLink);
    profileMenu.replaceChildren(profileButton, profileDropdown);

    profileButton.addEventListener("click", () => {
        const isOpening = profileDropdown.hidden;
        profileDropdown.hidden = !isOpening;
        profileButton.setAttribute("aria-expanded", String(isOpening));
    });
}

function renderNavigation(session) {
    const authenticated = session.authenticated;
    authLinks.forEach((link) => {
        link.hidden = authenticated;
    });

    profileMenu.hidden = !authenticated;
    profileMenu.parentElement.classList.toggle("is-authenticated", authenticated);
    if (editorPreviewLink) editorPreviewLink.hidden = authenticated;

    homeCtas.forEach((cta) => {
        if (authenticated) {
            cta.href = "portfolio.html?preview=1";
            cta.textContent = "My Portfolio";
        }
    });

    if (authenticated) renderProfileMenu(session);
}

document.addEventListener("click", (event) => {
    if (profileMenu && !profileMenu.contains(event.target)) closeProfileDropdown();
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeProfileDropdown(true);
});

async function initializeNavigation() {
    try {
        const session = await api("/session");
        if (typeof session.authenticated !== "boolean") {
            throw new Error("Invalid session status response.");
        }
        if (session.authenticated && (
            typeof session.firstName !== "string" ||
            typeof session.fullName !== "string" ||
            typeof session.username !== "string" ||
            !session.fullName.trim() ||
            !session.username.trim()
        )) {
            throw new Error("Invalid authenticated session profile.");
        }
        renderNavigation(session);

        if (session.authenticated && authPage) {
            window.location.replace("portfolio.html?preview=1");
        }
    } catch (error) {
        console.error("Unable to check the sign-in session:", error);
    }
}

initializeNavigation();
