const carousel = document.querySelector(".home-page .how-it-works");

if (carousel) {
    const slides = Array.from(carousel.querySelectorAll(".step-slide"));
    const navigationButtons = Array.from(carousel.querySelectorAll(".step-navigation-button"));
    const previousButton = carousel.querySelector(".carousel-previous");
    const nextButton = carousel.querySelector(".carousel-next");
    const currentStep = carousel.querySelector(".current-step");
    let activeIndex = 0;
    let touchStart = null;

    const showSlide = (index) => {
        activeIndex = (index + slides.length) % slides.length;

        slides.forEach((slide, slideIndex) => {
            slide.hidden = slideIndex !== activeIndex;
        });

        navigationButtons.forEach((button, buttonIndex) => {
            if (buttonIndex === activeIndex) {
                button.setAttribute("aria-current", "step");
            } else {
                button.removeAttribute("aria-current");
            }
        });

        currentStep.textContent = `Step ${String(activeIndex + 1).padStart(2, "0")} of ${String(slides.length).padStart(2, "0")}`;
    };

    previousButton.addEventListener("click", () => showSlide(activeIndex - 1));
    nextButton.addEventListener("click", () => showSlide(activeIndex + 1));

    navigationButtons.forEach((button, index) => {
        button.addEventListener("click", () => showSlide(index));
    });

    carousel.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft") {
            event.preventDefault();
            showSlide(activeIndex - 1);
        } else if (event.key === "ArrowRight") {
            event.preventDefault();
            showSlide(activeIndex + 1);
        }
    });

    const viewport = carousel.querySelector(".steps-viewport");
    viewport.addEventListener("touchstart", (event) => {
        touchStart = event.touches.length === 1
            ? { x: event.touches[0].clientX, y: event.touches[0].clientY }
            : null;
    }, { passive: true });

    viewport.addEventListener("touchend", (event) => {
        if (touchStart === null || event.changedTouches.length !== 1) {
            touchStart = null;
            return;
        }

        const distanceX = event.changedTouches[0].clientX - touchStart.x;
        const distanceY = event.changedTouches[0].clientY - touchStart.y;
        if (Math.abs(distanceX) >= 50 && Math.abs(distanceX) > Math.abs(distanceY)) {
            showSlide(activeIndex + (distanceX < 0 ? 1 : -1));
        }
        touchStart = null;
    }, { passive: true });

    viewport.addEventListener("touchcancel", () => {
        touchStart = null;
    }, { passive: true });
}
