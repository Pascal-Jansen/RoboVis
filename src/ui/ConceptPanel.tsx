/** One toggle per visualization concept. One concept is shown at a time. */
import { useStore } from "@/state/store";
import { CONCEPTS } from "@/concepts";
import { SectionTitle, Group, Row, Switch } from "./index";

export function ConceptPanel() {
  const concept = useStore((s) => s.conceptId);
  const setConcept = useStore((s) => s.setConceptId);
  return (
    <div className="concepts">
      <SectionTitle>Visualization concepts</SectionTitle>
      <Group>
        {CONCEPTS.map((c) => (
          <Row key={c.id} label={<span>{c.id} · {c.name}</span>}>
            <Switch checked={concept === c.id}
                    onChange={() => setConcept(concept === c.id ? null : c.id)}
                    ariaLabel={c.name} />
          </Row>
        ))}
      </Group>
    </div>
  );
}
