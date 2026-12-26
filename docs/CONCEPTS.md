# Visualization concepts

Every visual element has a level of data uncertainty.

- **Measured**: taken from tracked positions.
- **Inferred**: derived from tracked positions with a model or from a coded behavior.
- **Hypothetical**: never observed.

Hall's distances come from the literature. All other thresholds are set by the authors and are untested. Most of them can be changed in the legend of the concept.

## C1 Awareness Asymmetry

![C1](images/c1.jpg)

**Question.** Did the person notice the robot, and could the robot perceive the person?

| Element | Level | Rule |
|---|---|---|
| Perception shadow | Inferred | Two 2D laser scanners (front and rear, 270° field of view, 8 m range). Walls and the footprints of people (0.22 m radius) block the rays. |
| Awareness link | Inferred | The end at the person is green while a coded behavior toward the robot is active. The end at the robot is green while the person is inside the sensor reach and outside the shadow. |
| Robot reaction | Measured | A robot action while the person is the nearest one within 4 m. |

Code: [`src/concepts/c1.ts`](../src/concepts/c1.ts), [`src/scene/c1Layer.ts`](../src/scene/c1Layer.ts). Data: `perception.json`, `attention.json`.

## C2 Attention Transitions

![C2](images/c2.jpg)

**Question.** Which stage of attention toward the robot has each person reached?

| Stage | Behavior | Rule |
|---|---|---|
| 7 | Touching | A reach that comes within 1.3 m of the center of the robot |
| 6 | Blocking | Coded by hand |
| 5 | Changing course | A body turn while walking that ends within 1.5 m of the robot and came at least 1.0 m closer |
| 4 | Pointing | A reach that stays farther away than 1.3 m |
| 4 | Taking pictures | A phone held up toward the robot |
| 3 | Stopping to watch | Any coded span at a median speed below 0.3 m/s |
| 2 | Observing | A head or body turn while walking, held for at least 2.0 s, or a gesture |
| 1 | Noticing | A head or body turn while walking, held for less than 2.0 s |
| -1 | Distracted | Coded by hand |

All elements are inferred. Code: [`scripts/lib/derive.mjs`](../scripts/lib/derive.mjs), [`src/concepts/c2.ts`](../src/concepts/c2.ts), [`src/scene/c2Layer.ts`](../src/scene/c2Layer.ts). Data: `behaviors.json`.

## C3 Space Intrusion

![C3](images/c3.jpg)

**Question.** Whose personal space or group space does the robot enter?

| Element | Level | Rule |
|---|---|---|
| Personal zone, overlap | Inferred | 1.2 m from the outline of the body or the robot (Hall) |
| O-space | Inferred | The space that the members of a group face (Kendon) |
| Formation line and type | Measured | Computed from the positions and the facing of the members (Setti et al.) |

Without coded groups, people who stay within 3.6 m of one another form a group. Code: [`src/concepts/c3.ts`](../src/concepts/c3.ts), [`src/scene/c3Layer.ts`](../src/scene/c3Layer.ts). Data: `groups.json`.

## C4 Flow Deviation

![C4](images/c4.jpg)

**Question.** How far does a person depart from the line they were walking on?

| Element | Level | Rule |
|---|---|---|
| Walked line | Measured | The track of the person |
| Reference line | Hypothetical | The walking direction over the 1.5 s before the robot came within 3 m, extended straight |
| Band | Measured against the reference line | The band ends when the person is 8 m away from the robot |

Code: [`src/concepts/c4.ts`](../src/concepts/c4.ts), [`src/scene/c4Layer.ts`](../src/scene/c4Layer.ts). Data: `deviations.json`.

## C5 Adaptation Onset

![C5](images/c5.jpg)

**Question.** When does a person start to react to an action of the robot, and how?

| Element | Level | Rule |
|---|---|---|
| Robot action | Measured | Turns faster than 12°/s, stops, and slowdowns in the path of the robot |
| Onset glyph | Inferred | Coded by hand. Otherwise the first change of velocity within 8 m of the robot that is larger than any change of the same person beyond 8 m. |

A person with less than 1 s of data beyond 8 m takes the reference of the person with the most similar walking speed. Code: [`src/concepts/c5.ts`](../src/concepts/c5.ts), [`src/scene/c5Layer.ts`](../src/scene/c5Layer.ts). Data: `robot-actions.json`, `onsets.json`.

## C6 What-If Replay

![C6](images/c6.jpg)

**Question.** What else could the robot and the person have done at this moment? Pause the scene to see the alternatives.

| Element | Level | Rule |
|---|---|---|
| Robot ghosts | Hypothetical | One path per action, within the speed and turn limits of the recorded routes |
| Reaction ghosts | Hypothetical | One path per reaction of the nearest person |

The opacity of a ghost increases with its likelihood. The likelihoods are set by hand. Code: [`src/concepts/c6.ts`](../src/concepts/c6.ts), [`src/scene/c6Layer.ts`](../src/scene/c6Layer.ts). Data: `alternatives.json`.

## References

- E. T. Hall. 1969. *The Hidden Dimension.*
- A. Kendon. 1990. *Conducting Interaction: Patterns of Behavior in Focused Encounters.*
- F. Setti, C. Russell, C. Bassetti, and M. Cristani. 2015. F-Formation Detection: Individuating Free-Standing Conversational Groups in Images. *PLOS ONE.* https://doi.org/10.1371/journal.pone.0123783

The [paper](https://doi.org/10.1145/3856830.3876673) derives the concepts from expert interviews and field studies and lists all sources.
