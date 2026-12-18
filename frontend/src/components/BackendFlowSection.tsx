"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  BackendPipelineScene,
  type FlowMode,
  type NodeFocus,
} from "@/components/BackendPipelineScene";

interface FlowStep {
  num: string;
  node: Exclude<NodeFocus, "overview">;
  title: string;
  body: string;
}

const FLOW_META: Record<
  FlowMode,
  { summary: string; steps: FlowStep[] }
> = {
  claim: {
    summary:
      "Two volunteers click Claim at the exact same time; DynamoDB locks the bundle for the first driver and rejects the duplicate.",
    steps: [
      {
        num: "01",
        node: "api",
        title: "API Gateway receives both clicks",
        body: "Harshit and Prasanna both send POST /bundles/101/claim, routed straight into AWS Lambda.",
      },
      {
        num: "02",
        node: "lambda",
        title: "Lambda stamps server time",
        body: "Computes a 45-minute lease deadline on the server and sends a conditional UpdateItem.",
      },
      {
        num: "03",
        node: "dynamo",
        title: "DynamoDB locks once, rejects duplicate",
        body: "Harshit gets 200 OK as the clamp locks; Prasanna gets 409 Conflict and EventBridge starts the 45m clock.",
      },
      {
        num: "04",
        node: "sns",
        title: "SNS confirms pickup dispatch",
        body: "Confirmation triggers an Amazon SNS notification with pickup hub details.",
      },
    ],
  },
  shortage: {
    summary:
      "When a shelter drops below its blanket minimum, Remora recalls who has a car nearby and Amazon SNS alerts them.",
    steps: [
      {
        num: "01",
        node: "api",
        title: "Shelter logs low stock",
        body: "POST /shelters/s2/stock reports 14 blankets left at Yamuna Pushta Rain Basera.",
      },
      {
        num: "02",
        node: "lambda",
        title: "Lambda detects threshold crossing",
        body: "Compares live stock against the 20-blanket minimum and writes the deficit to DynamoDB.",
      },
      {
        num: "03",
        node: "remora",
        title: "Remora recalls volunteer context",
        body: "Queries recent volunteer check-ins to match Prasanna's SUV in Central Delhi.",
      },
      {
        num: "04",
        node: "sns",
        title: "SNS sends targeted alert",
        body: "Publishes a personalized alert naming Prasanna, the deficit, and the nearest open bundle.",
      },
    ],
  },
  expiry: {
    summary:
      "Every 5 minutes, EventBridge checks for unconfirmed 45-minute holds and returns abandoned bundles to Available.",
    steps: [
      {
        num: "01",
        node: "eventbridge",
        title: "EventBridge 5-min cron fires",
        body: "Scheduled rule invokes the sweep Lambda and finds a bundle locked past its 45-minute deadline.",
      },
      {
        num: "02",
        node: "dynamo",
        title: "DynamoDB lifts expired lock",
        body: "Conditional update clears claimedBy only if status is still LOCKED, leaving pickups untouched.",
      },
      {
        num: "03",
        node: "sns",
        title: "Bundle returns to pool",
        body: "Bundle #101 becomes Available again so nearby volunteers can claim and deliver it.",
      },
    ],
  },
};

export function BackendFlowSection() {
  const [mode, setMode] = useState<FlowMode>("claim");
  const [focusNode, setFocusNode] = useState<NodeFocus>("overview");
  const [replayTrigger, setReplayTrigger] = useState(0);
  const [activeStep, setActiveStep] = useState(0);

  const meta = FLOW_META[mode];

  return (
    <section
      id="aws-pipeline"
      className="border-b border-[rgba(15,23,42,0.09)] bg-[#F4F7FB] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Header Row */}
        <div className="max-w-2xl">
          <p className="font-mono-tabular text-xs font-semibold text-[#2563EB]">
            01. Inside the AWS Pipeline
          </p>
          <h2 className="mt-2 text-[clamp(2rem,3.6vw,3.1rem)] font-bold leading-[1.06] tracking-[-0.03em] text-[#0F172A] [text-wrap:balance]">
            What happens in the background the instant you click claim.
          </h2>
          <p className="mt-3 max-w-[58ch] text-[15px] leading-relaxed text-[#475569]">
            {meta.summary}
          </p>
        </div>

        {/* 3D Stage Card */}
        <div className="relative mt-8 h-[420px] overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white shadow-[0_14px_44px_-24px_rgba(15,23,42,0.15)] sm:h-[500px] lg:h-[540px]">
          <BackendPipelineScene
            mode={mode}
            focusNode={focusNode}
            replayTrigger={replayTrigger}
            onSelectNode={setFocusNode}
            onStepChange={setActiveStep}
          />

          {focusNode !== "overview" && (
            <button
              type="button"
              onClick={() => setFocusNode("overview")}
              className="btn-frost absolute right-4 top-4 z-20 whitespace-nowrap shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              Reset view
            </button>
          )}

          {/* Mode toggle + Replay in bottom-right of 3D stage */}
          <div className="absolute bottom-4 right-4 z-20 flex flex-wrap items-center justify-end gap-2">
            <div
              className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[rgba(15,23,42,0.09)] bg-white p-1 shadow-sm"
              role="group"
              aria-label="AWS pipeline flow mode"
            >
              {(
                [
                  { id: "claim", label: "Claim & lock" },
                  { id: "shortage", label: "Shortage → SNS" },
                  { id: "expiry", label: "Lease expiry" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id);
                    setActiveStep(0);
                  }}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    mode === tab.id
                      ? "bg-[#2563EB] text-white"
                      : "text-[#475569] hover:text-[#0F172A]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setReplayTrigger((t) => t + 1)}
              className="btn-frost inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-sm"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Replay
            </button>
          </div>
        </div>

        {/* Quiet Single-Row Helper Line */}
        <div className="mt-4 flex flex-col justify-between gap-2 text-xs text-[#64748B] sm:flex-row sm:items-center">
          <span>Drag to orbit · Click any AWS icon to zoom in</span>
          <span>
            Blue: Claim · Rose: Rejected / Low stock · Teal: 5-min timer · Pink:
            SNS alert
          </span>
        </div>

        {/* Unified Step Ledger Bar (replaces generic card grid) */}
        <div
          className={`mt-8 grid divide-y divide-[rgba(15,23,42,0.09)] overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)] sm:divide-x sm:divide-y-0 ${
            mode === "expiry"
              ? "sm:grid-cols-3"
              : "sm:grid-cols-2 lg:grid-cols-4"
          }`}
        >
          {meta.steps.map((step, idx) => {
            const isHighlighted = idx === activeStep;
            return (
              <button
                key={step.num}
                type="button"
                onClick={() => setFocusNode(step.node)}
                className={`relative p-5 text-left transition-colors duration-200 ${
                  isHighlighted
                    ? "bg-[#EFF6FF]/55"
                    : "bg-white hover:bg-[#F8FAFC]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 top-0 h-0.5 transition-opacity duration-200 ${
                    isHighlighted ? "bg-[#2563EB] opacity-100" : "opacity-0"
                  }`}
                />
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono-tabular text-xs font-semibold ${
                      isHighlighted ? "text-[#2563EB]" : "text-[#64748B]"
                    }`}
                  >
                    {step.num}
                  </span>
                  <span className="text-[11px] font-medium text-[#64748B]">
                    Zoom →
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-bold text-[#0F172A]">
                  {step.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
                  {step.body}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
