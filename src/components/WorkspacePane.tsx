"use client";
import type { ComponentProps } from "react";
import { isWorkspacePage, type Page } from "../lib/types";
import {lazy} from "react";
const EditorPane=lazy(()=>import("./EditorPane"));

import StudySetView from "../features/study/components/StudySetView";

type WithoutPage<T> = Omit<T, "page">;
export default function WorkspacePane({ page, editor, study }: {
  page: Page | null;
  editor: WithoutPage<ComponentProps<typeof EditorPane>>;
  study: WithoutPage<ComponentProps<typeof StudySetView>>;

}) {
  if (page?.kind === "study_set") return <StudySetView key={page.id} page={page} {...study} />;

  if (page && !isWorkspacePage(page)) return null;
  return <EditorPane key={page?.id ?? "empty"} page={page} {...editor} />;
}
