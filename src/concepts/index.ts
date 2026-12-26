/** The six visualization concepts: names, information needs, and the scene layers each one uses.
 *
 *  Each concept has a model in this folder (`c1.ts` to `c6.ts`) and a 3D layer in `src/scene`.
 *  docs/CONCEPTS.md lists the data, the rules, and the thresholds of every concept. */
import type { VizKey } from "@/state/store";

export type Need = "N1 Awareness" | "N2 Proxemics" | "N3 Adaptation";

export type Concept = {
  id: "C1" | "C2" | "C3" | "C4" | "C5" | "C6";
  name: string;
  need: Need;
  /** The question the concept answers, shown at the top of its legend. */
  shows: string;
};

export const CONCEPTS: Concept[] = [
  { id: "C1", name: "Awareness Asymmetry", need: "N1 Awareness",
    shows: "Did the person notice the robot, and could the robot perceive the person?" },
  { id: "C2", name: "Attention Transitions", need: "N1 Awareness",
    shows: "Which stage of attention toward the robot has each person reached?" },
  { id: "C3", name: "Space Intrusion", need: "N2 Proxemics",
    shows: "Whose personal space or group space does the robot enter?" },
  { id: "C4", name: "Flow Deviation", need: "N2 Proxemics",
    shows: "How far does a person depart from the line they were walking on?" },
  { id: "C5", name: "Adaptation Onset", need: "N3 Adaptation",
    shows: "When does a person start to react to an action of the robot, and how?" },
  { id: "C6", name: "What-If Replay", need: "N3 Adaptation",
    shows: "What else could the robot and the person have done at this moment?" },
];

export const conceptById = (id: string): Concept | undefined =>
  CONCEPTS.find((c) => c.id === id);

/** Scene layers that are switched on or off when a concept is selected. */
export const CONCEPT_VIZ: Record<string, Partial<Record<VizKey, boolean>>> = {
  C1: { trajectories: false, robotPath: false },
  C2: { trajectories: true, robotPath: false },
  C3: { trajectories: false, robotPath: false },
  C4: { trajectories: true, robotPath: false },
  C5: { trajectories: true, robotPath: true },
  C6: { trajectories: false, robotPath: false },
};
