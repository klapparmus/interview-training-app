import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Layers } from 'lucide-react';
import type { ProgressiveArchStep } from '../engine/designStudio';
import { ArchitectureDiagramView } from './ArchitectureDiagramView';
import { RichInlineText } from './RichInlineText';

export interface ProgressiveArchitectureViewProps {
  steps: ProgressiveArchStep[];
  problemTitle: string;
}

export const ProgressiveArchitectureView: React.FC<
  ProgressiveArchitectureViewProps
> = ({ steps, problemTitle }) => {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    setStepIndex(0);
  }, [problemTitle]);

  if (steps.length === 0) return null;

  const clamped = Math.max(0, Math.min(stepIndex, steps.length - 1));
  const activeStep = steps[clamped];

  return (
    <section
      data-testid="progressive-architecture"
      className="card"
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div>
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--accent)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Layers size={13} aria-hidden="true" />
            <span>How the System Builds Up — Step by Step</span>
          </span>
          <h2 className="font-display" style={{ fontSize: 18, marginTop: 2 }}>
            {activeStep.title}
          </h2>
        </div>

        <span
          data-testid="arch-step-counter"
          className="badge badge-terracotta font-mono"
        >
          Step {activeStep.stepNumber} of {activeStep.totalSteps}
        </span>
      </div>

      {/* Plain-English explanation of what this layer does and why it exists */}
      <div
        className="card-subtle"
        style={{
          padding: '12px 14px',
          fontSize: 14,
          lineHeight: 1.6,
          color: 'var(--ink)',
          borderColor: 'var(--accent-border)',
          backgroundColor: 'var(--accent-soft)',
        }}
      >
        <strong style={{ color: 'var(--accent)' }}>
          What {activeStep.addedTierLabel} does &amp; why:{' '}
        </strong>
        <RichInlineText text={activeStep.whyThisLayer} />
      </div>

      {/* Live Layer-by-Layer Architecture SVG */}
      <ArchitectureDiagramView
        diagram={activeStep.diagram}
        highlightNodeIds={activeStep.highlightNodeIds}
        title={`${problemTitle} — Layer ${activeStep.stepNumber}/${activeStep.totalSteps}`}
        testId="architecture-diagram"
      />

      {/* Step Controls (>=44px tap targets) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <button
          type="button"
          className="btn btn-secondary"
          disabled={clamped === 0}
          onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
          aria-label="Previous architecture layer"
          style={{ flex: 1, padding: '0 12px' }}
        >
          <ChevronLeft size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
          <span>Previous</span>
        </button>

        <button
          type="button"
          className="btn btn-primary"
          disabled={clamped >= steps.length - 1}
          onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
          aria-label="Next architecture layer"
          style={{ flex: 1, padding: '0 12px' }}
        >
          <span>
            {clamped >= steps.length - 1 ? 'All Layers' : 'Next Layer'}
          </span>
          <ChevronRight size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
        </button>
      </div>
    </section>
  );
};
