"use client";

import { cn } from "@/lib/utils";
import { Check } from "lucide-react";

interface OnboardingProgressProps {
  currentStep: number;
  totalSteps?: number;
  steps?: Array<{
    number: number;
    label: string;
  }>;
}

const STEPS = [
  { number: 1, label: "Setup" },
  { number: 2, label: "Verification" },
  { number: 3, label: "Menu" },
  { number: 4, label: "Complete" },
];

export default function OnboardingProgress({
  currentStep,
  totalSteps = 4,
  steps: customSteps,
}: OnboardingProgressProps) {
  const steps = (customSteps && customSteps.length > 0
    ? customSteps
    : STEPS
  ).slice(0, totalSteps);
  const activeStep =
    steps.find((step) => step.number === currentStep) ||
    steps[Math.max(0, Math.min(steps.length - 1, currentStep - 1))];

  return (
    <div className="w-full mb-8">
      <div className="mb-4 flex items-center justify-between text-sm">
        <span className="font-medium text-text-primary">
          Step {Math.min(currentStep, steps.length)} of {steps.length}
        </span>
        <span className="text-text-muted">
          {activeStep?.label || "Onboarding"}
        </span>
      </div>

      {/* Mobile: Simple dots */}
      <div className="flex justify-center gap-2 md:hidden">
        {steps.map((step) => (
          <div
            key={step.number}
            className={cn(
              "w-2.5 h-2.5 rounded-full transition-colors",
              step.number < currentStep
                ? "bg-primary"
                : step.number === currentStep
                ? "bg-accent"
                : "bg-border"
            )}
          />
        ))}
      </div>

      {/* Desktop: Full progress bar */}
      <div className="hidden md:block">
        <div className="flex items-start">
          {steps.map((step, index) => (
            <div key={step.number} className="flex items-center flex-1">
              {/* Step circle and label */}
              <div className="flex flex-col items-center w-full">
                <div className="flex items-center w-full">
                  {/* Left connector */}
                  <div
                    className={cn(
                      "flex-1 h-0.5 rounded transition-colors",
                      index > 0
                        ? steps[index - 1].number < currentStep
                          ? "bg-primary"
                          : "bg-border"
                        : "bg-transparent"
                    )}
                  />

                  {/* Circle */}
                  <div
                    className={cn(
                      "w-10 h-10 rounded-full flex items-center justify-center font-semibold text-sm transition-all shrink-0",
                      step.number < currentStep
                        ? "bg-primary text-white"
                        : step.number === currentStep
                        ? "bg-accent text-white ring-4 ring-accent/20"
                        : "bg-surface-light text-text-muted border-2 border-border"
                    )}
                  >
                    {step.number < currentStep ? (
                      <Check className="w-5 h-5" />
                    ) : (
                      step.number
                    )}
                  </div>

                  {/* Right connector */}
                  <div
                    className={cn(
                      "flex-1 h-0.5 rounded transition-colors",
                      index < steps.length - 1
                        ? step.number < currentStep
                          ? "bg-primary"
                          : "bg-border"
                        : "bg-transparent"
                    )}
                  />
                </div>

                {/* Label */}
                <span
                  className={cn(
                    "mt-2 block w-full text-xs font-medium text-center",
                    step.number <= currentStep
                      ? "text-text-primary"
                      : "text-text-muted"
                  )}
                >
                  {step.label}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
