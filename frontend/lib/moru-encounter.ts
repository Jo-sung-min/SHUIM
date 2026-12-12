import { ENCOUNTER_STAGES, petRequest, type EncounterStage, type PetView } from "./pet";

export type StoryPage = Exclude<EncounterStage, "complete">;
const GUEST_PAGE = "sorow.moru.encounter.guest.v1";
const HANDOFF = "sorow.moru.encounter.handoff.v1";

export function guestStoryPage(): StoryPage {
  try {
    const saved = window.localStorage.getItem(GUEST_PAGE);
    return ENCOUNTER_STAGES.find((page): page is StoryPage => page !== "complete" && page === saved) ?? "window";
  } catch { return "window"; }
}

export function saveGuestStoryPage(page: StoryPage) {
  try { window.localStorage.setItem(GUEST_PAGE, page); } catch { /* The current visit still works without storage. */ }
}

export function requestStoryHandoff() {
  try { window.sessionStorage.setItem(HANDOFF, "pending"); } catch { /* A new account can start its story after login. */ }
}

/** Only a guest who chose to sign in on the hatch page hands their completed story to an account. */
export async function finishGuestStory(pet: PetView, userId: string, isCurrent: () => boolean): Promise<PetView> {
  if (!pet.encounterStage || !isCurrent()) return pet;
  try {
    const owner = window.sessionStorage.getItem(HANDOFF);
    if (owner !== "pending" && owner !== userId) return pet;
    window.sessionStorage.setItem(HANDOFF, userId);
  } catch { return pet; }

  let current = pet;
  for (const stage of ENCOUNTER_STAGES.slice(1)) {
    if (!isCurrent()) return current;
    if (ENCOUNTER_STAGES.indexOf(current.encounterStage ?? "complete") >= ENCOUNTER_STAGES.indexOf(stage)) continue;
    current = await petRequest("/encounter", { stage }, "POST");
    if (!current.encounterStage) return current;
  }
  if (isCurrent() && current.encounterStage === "complete") {
    try {
      window.sessionStorage.removeItem(HANDOFF);
      window.localStorage.removeItem(GUEST_PAGE);
    } catch { /* Repeating a completed handoff is safe. */ }
  }
  return current;
}
