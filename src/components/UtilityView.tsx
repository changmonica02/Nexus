"use client";
import DrawWorkspace from "./DrawWorkspace";
import CounterWorkspace from "../features/tools/CounterWorkspace";
import type { Page } from "../lib/types";

export default function UtilityView({ page, onUpdate, onBack }: { page: Page; onUpdate: (patch: Partial<Page>) => void; onBack: () => void }) {
  if(page.kind==="draw")return <DrawWorkspace key={page.id} page={page} onUpdate={onUpdate} onBack={onBack}/>;
  if(page.kind==="counter")return <CounterWorkspace key={page.id} page={page} onUpdate={onUpdate} onBack={onBack}/>;
  return null;
}
