"use client";

import Link from "next/link";
import { useState } from "react";

export type SetupChecklistProps = {
  hasTrafficSource: boolean;
  hasOffer: boolean;
  hasCampaign: boolean;
  hasActivity: boolean;
  firstCampaignId?: string;
};

type SetupStep = {
  number: number;
  title: string;
  description: string;
  href: string;
  ctaLabel: string;
  done: boolean;
};

export default function SetupChecklist({
  hasTrafficSource,
  hasOffer,
  hasCampaign,
  hasActivity,
  firstCampaignId,
}: SetupChecklistProps) {
  const steps: SetupStep[] = [
    {
      number: 1,
      title: "Add Traffic Source",
      description: "Where ad clicks come from & postback URL",
      href: "/admin/traffic-sources",
      ctaLabel: "Add source",
      done: hasTrafficSource,
    },
    {
      number: 2,
      title: "Add Offer",
      description: "Your money-site destination URL",
      href: "/admin/offers",
      ctaLabel: "Add offer",
      done: hasOffer,
    },
    {
      number: 3,
      title: "Create Campaign",
      description: "Connects traffic source + offer",
      href: "/admin/campaigns/new",
      ctaLabel: "Create campaign",
      done: hasCampaign,
    },
    {
      number: 4,
      title: "Install & Test",
      description: "Copy tracking URL / GTM tag & send a test visit",
      href: firstCampaignId ? `/admin/campaigns/${firstCampaignId}/setup` : "/admin/campaigns",
      ctaLabel: "Open setup",
      done: hasActivity,
    },
  ];

  const completedCount = steps.filter((step) => step.done).length;
  const allComplete = completedCount === steps.length;
  const nextStepIndex = steps.findIndex((step) => !step.done);
  const [open, setOpen] = useState(!allComplete);

  if (allComplete && !open) {
    return (
      <div className="mt-6 flex items-center justify-end">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 border-2 border-[#121212] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-[#121212] hover:bg-[#F0C020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
        >
          <span className="inline-flex h-4 w-4 items-center justify-center bg-[#F0C020] text-[10px] font-bold text-[#121212]">✓</span>
          Setup guide
        </button>
      </div>
    );
  }

  return (
    <section
      className="mt-6 border-2 border-[#121212] bg-[#FFFFFF]"
      aria-labelledby="setup-checklist-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#121212] bg-[#F0F0F0] px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2
            id="setup-checklist-heading"
            className="text-xs font-semibold uppercase tracking-[0.14em] text-[#121212]"
          >
            Setup guide
          </h2>
          <span className="border border-[#121212] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#121212]">
            {completedCount}/{steps.length} complete
          </span>
        </div>
        {allComplete ? (
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-xs font-semibold uppercase tracking-[0.1em] text-[#121212] underline-offset-4 hover:text-[#D02020] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
          >
            Hide guide
          </button>
        ) : null}
      </div>

      <ol className="grid gap-px bg-[#121212] sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, index) => {
          const isNext = index === nextStepIndex;
          return (
            <li
              key={step.number}
              className="flex flex-col justify-between gap-4 bg-[#FFFFFF] p-4 sm:p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center border border-[#121212] font-mono text-xs font-bold ${
                      step.done
                        ? "bg-[#F0C020] text-[#121212]"
                        : isNext
                          ? "bg-[#1040C0] text-[#FFFFFF]"
                          : "bg-[#F0F0F0] text-[#121212]"
                    }`}
                    aria-hidden="true"
                  >
                    {step.done ? "✓" : step.number}
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#3e4855]">
                    {step.done ? "Done" : isNext ? "Next step" : `Step ${step.number}`}
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-semibold text-[#121212]">{step.title}</h3>
                <p className="mt-1 text-xs leading-5 text-[#3e4855]">{step.description}</p>
              </div>
              <div>
                {isNext ? (
                  <Link
                    href={step.href}
                    className="inline-flex items-center border-2 border-[#121212] bg-[#1040C0] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#0B2F96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
                  >
                    {step.ctaLabel} →
                  </Link>
                ) : (
                  <Link
                    href={step.href}
                    className="inline-flex items-center border border-[#121212] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#121212] hover:bg-[#F0C020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
                  >
                    {step.done ? "Manage" : step.ctaLabel} →
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
