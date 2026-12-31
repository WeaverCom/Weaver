/** Connecting a Firebase project someone else already set up: Weaver says so and asks first. */
import { projectOwner, type ProjectOwner } from "../platform/firebase";
import { ask } from "./confirm";
import { t } from "@/i18n";

/** Whose project it was, or undefined when it's someone else's and the person stopped there. */
export async function askIfTaken(link: { apiKey: string; projectId: string }): Promise<ProjectOwner | undefined> {
  const owner = await projectOwner(link);
  if (owner !== "taken") return owner;
  const go = await ask({
    title: t("This Firebase is already connected"),
    body: t(
      "Someone else, or another device of yours, set up the project {name}.\n\nIf it was you, cancel and paste that device's transfer code here (Settings).\n\nIf you go on, this device becomes the one that set it up and starts its own separate space. What's already there isn't deleted.",
      { name: link.projectId },
    ),
    action: t("Connect anyway"),
    danger: true,
  });
  return go ? owner : undefined;
}
