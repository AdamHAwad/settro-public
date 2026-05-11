"use client";

import { useEffect, useState } from "react";
import confetti from "canvas-confetti";

export function WelcomeConfetti() {
  const [shouldShow, setShouldShow] = useState(false);

  useEffect(() => {
    // Check if user just completed onboarding
    const onboardingComplete = sessionStorage.getItem("settro_onboarding_complete");

    if (onboardingComplete === "true") {
      setShouldShow(true);
      // Clear the flag so it doesn't show again on refresh
      sessionStorage.removeItem("settro_onboarding_complete");

      // Fire confetti
      const duration = 3000;
      const animationEnd = Date.now() + duration;
      const colors = ["#8b5cf6", "#f97316", "#22c55e", "#06b6d4", "#ec4899"];

      const randomInRange = (min: number, max: number) => {
        return Math.random() * (max - min) + min;
      };

      const frame = () => {
        confetti({
          particleCount: 3,
          angle: 60,
          spread: 55,
          origin: { x: 0, y: 0.7 },
          colors: colors,
        });
        confetti({
          particleCount: 3,
          angle: 120,
          spread: 55,
          origin: { x: 1, y: 0.7 },
          colors: colors,
        });

        if (Date.now() < animationEnd) {
          requestAnimationFrame(frame);
        }
      };

      // Initial burst
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        colors: colors,
      });

      // Continuous confetti from sides
      frame();

      // Final burst after a delay
      setTimeout(() => {
        confetti({
          particleCount: 50,
          angle: 60,
          spread: 80,
          origin: { x: 0, y: 0.65 },
          colors: colors,
        });
        confetti({
          particleCount: 50,
          angle: 120,
          spread: 80,
          origin: { x: 1, y: 0.65 },
          colors: colors,
        });
      }, 1500);
    }
  }, []);

  // This component doesn't render anything visible
  return null;
}
