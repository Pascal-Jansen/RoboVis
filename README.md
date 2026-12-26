<div align="center">

# RoboVis

**Visualization Concepts for Analyzing Public Human-Robot Interaction**

[![Paper](https://img.shields.io/badge/Paper-10.1145%2F3856830.3876673-0b57d0)](https://doi.org/10.1145/3856830.3876673)
[![CHI 2027](https://img.shields.io/badge/CHI-2027-8a1c5a)](https://chi2027.acm.org)
[![Code archive](https://img.shields.io/badge/Code_archive-10.5281%2Fzenodo.25659817-4b5563)](https://doi.org/10.5281/zenodo.25659817)
[![Live demo](https://img.shields.io/badge/Live-demo-0f8a8a)](https://pascal-jansen.github.io/RoboVis/)
[![CI](https://github.com/Pascal-Jansen/RoboVis/actions/workflows/ci.yml/badge.svg)](https://github.com/Pascal-Jansen/RoboVis/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-3c3c43)](LICENSE)

[Pascal Jansen](https://orcid.org/0000-0002-9335-5462)<sup>1</sup> ·
[Richard Reiber](https://orcid.org/0009-0003-0336-9727)<sup>1</sup> ·
[Alexander Häusele](https://orcid.org/0000-0001-7005-1485)<sup>1</sup> ·
[Linda Miller](https://orcid.org/0000-0002-5884-5618)<sup>2</sup> ·
[Johannes Kraus](https://orcid.org/0000-0001-7015-8477)<sup>3</sup> ·
[Enrico Rukzio](https://orcid.org/0000-0002-4213-2226)<sup>1</sup> ·
[Mark Colley](https://orcid.org/0000-0001-5207-5029)<sup>4</sup>

<sup>1</sup> Institute of Media Informatics, Ulm University ·
<sup>2</sup> Institute of Psychology and Education, Dept. Human Factors, Ulm University<br>
<sup>3</sup> Institute of Psychology, Johannes Gutenberg University Mainz ·
<sup>4</sup> UCL Interaction Centre, London

![A recording of a robot among pedestrians blends into its 3D reconstruction with awareness links between the robot and the people.](docs/images/teaser.jpg)

[**Paper**](https://doi.org/10.1145/3856830.3876673) ·
[**Live demo**](https://pascal-jansen.github.io/RoboVis/) ·
[**Quick start**](#quick-start) ·
[**Concepts**](docs/CONCEPTS.md) ·
[**Data format**](docs/DATA_FORMAT.md) ·
[**Citation**](#citation)

</div>

## Abstract

Designing robot behavior for public spaces requires analyzing robot-pedestrian encounters, yet such data is often scattered across camera recordings, complicating analysis. 3D reconstruction tools could aggregate this data, but they focus on people, while robot visualization tools show a single robot from its own perspective. A public encounter involves one robot among many pedestrians. We present RoboVis, a visual analytics tool that reconstructs field recordings as a 3D scene and overlays six visualization concepts. The concepts address information needs on awareness, proxemics, and adaptation, derived from expert interviews (N=6) and field-study literature, and mark each visual element as measured, inferred, or hypothetical. A walkthrough of three analysis tasks demonstrates the tool's benefits and limitations. In a preliminary, first-use, hands-on review (N=6), reviewers identified the robot's modeled sensor reach as information beyond the video and questioned how inferred visual elements were derived. We derive design implications for visualizing public human-robot interaction.

## The tool

![The RoboVis interface with a synthetic scene: camera videos, 3D view, inspector, and timeline.](docs/images/demo.gif)

RoboVis runs in the browser. It shows the people as bodies on the floor of the recorded place, the robot on its path, the videos of the static cameras, and a timeline of events. All views follow the same clock. The view can be moved freely or attached to the robot, to a person, or to a camera.

## Six visualization concepts

| N1 Awareness | N2 Proxemics | N3 Adaptation |
|:---:|:---:|:---:|
| ![C1](docs/images/c1.jpg) | ![C3](docs/images/c3.jpg) | ![C5](docs/images/c5.jpg) |
| **C1 Awareness Asymmetry**<br>Did the person notice the robot, and could the robot perceive the person? | **C3 Space Intrusion**<br>Whose personal space or group space does the robot enter? | **C5 Adaptation Onset**<br>When does a person start to react to an action of the robot, and how? |
| ![C2](docs/images/c2.jpg) | ![C4](docs/images/c4.jpg) | ![C6](docs/images/c6.jpg) |
| **C2 Attention Transitions**<br>Which stage of attention toward the robot has each person reached? | **C4 Flow Deviation**<br>How far does a person depart from the line they were walking on? | **C6 What-If Replay**<br>What else could the robot and the person have done at this moment? |

[docs/CONCEPTS.md](docs/CONCEPTS.md) lists the rule, the thresholds, and the level of data uncertainty of every visual element.

## Quick start

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/Pascal-Jansen/RoboVis.git
cd RoboVis
npm ci
npm run dev
```

Open http://localhost:5173. The first of two demo scenes loads.

1. Press the space bar to play the scene.
2. Switch on a concept at the bottom right of the 3D view. Its legend and parameters appear at the bottom left.
3. Click a person or the robot to see their measured values in the inspector.
4. For C6, pause the scene to see the alternatives.
5. Choose the second scene in the menu File.

The two scenes are synthetic. [`scripts/make-demo.mjs`](scripts/make-demo.mjs) generates their tracks, routes, and annotations, and their camera videos are renderings of the 3D scene. They contain no recordings of people.

## Use your own recordings

1. Describe the place in `public/site.json` and the cameras in `public/cameras.json`.
2. Add a folder to `public/scenes/` with the tracks of the people and the path of the robot. `npm run import:csv` converts trajectories from a CSV file. [`scripts/phalp_to_json.py`](scripts/phalp_to_json.py) converts the tracking results of [4D-Humans](https://github.com/shubham-goel/4D-Humans) for one calibrated camera.
3. Add the scene to `public/scenes/index.json`.
4. Code when people look at, turn to, reach for, or film the robot. `npm run derive` computes the behaviors, the awareness links, and the robot actions from these spans.
5. Run `npm run validate` to check all files.

[docs/DATA_FORMAT.md](docs/DATA_FORMAT.md) describes every file. Keep recordings of real people in `public/private/`, which git ignores.

## Repository layout

| Path | Content |
|---|---|
| `src/concepts/` | Models of the six concepts, one file each |
| `src/scene/` | The 3D view and one layer per concept (three.js) |
| `src/ui/` | Panels, timeline, legends, and labels (React) |
| `src/data/` | Loaders, camera geometry, and robot models |
| `src/state/` | Application state, events, and filters |
| `scripts/` | Demo data, derivation of annotations, import, and validation |
| `public/` | Site, cameras, robot model, and scenes |
| `tests/` | Tests for the concepts, the derivation rules, and the projection |

| Command | Effect |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Type check and static build in `dist/`, which runs on any web server |
| `npm test` | Tests |
| `npm run validate` | Checks the scene files |
| `npm run derive` | Computes annotations from the coded spans |
| `npm run make:demo` | Regenerates the demo scenes |

## Citation

```bibtex
@inproceedings{jansen2027robovis,
  author    = {Jansen, Pascal and Reiber, Richard and H{\"a}usele, Alexander and Miller, Linda and Kraus, Johannes and Rukzio, Enrico and Colley, Mark},
  title     = {{RoboVis}: Visualization Concepts for Analyzing Public Human-Robot Interaction},
  booktitle = {Proceedings of the 2027 CHI Conference on Human Factors in Computing Systems},
  series    = {CHI '27},
  year      = {2027},
  isbn      = {9798400730719},
  publisher = {Association for Computing Machinery},
  address   = {New York, NY, USA},
  location  = {Pittsburgh, PA, USA},
  doi       = {10.1145/3856830.3876673},
  url       = {https://doi.org/10.1145/3856830.3876673}
}
```

Each release of the code is archived on Zenodo under [10.5281/zenodo.25659817](https://doi.org/10.5281/zenodo.25659817). This DOI always leads to the latest version.

## License

The code and the demo data are available under the [MIT license](LICENSE). The teaser image is Figure 1 of the paper and is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Questions and bug reports are welcome as [issues](https://github.com/Pascal-Jansen/RoboVis/issues). [CONTRIBUTING.md](CONTRIBUTING.md) explains the development setup.
