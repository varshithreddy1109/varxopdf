import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { FaqItem } from '@/types';

interface FaqAccordionProps {
  items: FaqItem[];
}

export function FaqAccordion({ items }: FaqAccordionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
      {items.map((item, index) => {
        const isOpen = openIndex === index;
        const panelId = `faq-panel-${index}`;
        const triggerId = `faq-trigger-${index}`;

        return (
          <div key={item.question} className="px-5 py-4">
            <button
              id={triggerId}
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenIndex(isOpen ? null : index)}
              className="flex w-full items-center justify-between gap-4 text-left text-sm font-semibold text-navy-950 focus-visible:outline-2"
            >
              <span>{item.question}</span>
              <Plus
                className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                  isOpen ? 'rotate-45 text-accent-700' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            <div
              id={panelId}
              role="region"
              aria-labelledby={triggerId}
              hidden={!isOpen}
              className="mt-2.5 pr-6 text-sm leading-relaxed text-slate-600"
            >
              <p>{item.answer}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
