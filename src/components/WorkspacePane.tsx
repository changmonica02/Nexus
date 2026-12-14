"use client";
import type { ComponentProps } from "react";
import type { Page } from "../lib/types";
import EditorPane from "./EditorPane";
import PresentationView from "./PresentationView";
import StudySetView from "../features/study/components/StudySetView";

type WithoutPage<T> = Omit<T, "page">;
export default function WorkspacePane({ page, editor, study, presentation }: {
  page: Page | null;
  editor: WithoutPage<ComponentProps<typeof EditorPane>>;
  study: WithoutPage<ComponentProps<typeof StudySetView>>;
  presentation: WithoutPage<ComponentProps<typeof PresentationView>>;
}) {
  if (page?.kind === "study_set") return <StudySetView key={page.id} page={page} {...study} />;
  if (page?.kind === "presentation") return <PresentationView key={page.id} page={page} {...presentation} />;
  if (page?.kind === "creative" || page?.kind === "novel_chapter") return null;
  return <EditorPane key={page?.id ?? "empty"} page={page} {...editor} />;
}
