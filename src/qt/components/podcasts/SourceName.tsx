/** The app that an episode is published with, when it is not Q-Tube: a small fact among the others. */
export function SourceName({
  v,
}: {
  /** `sourceId`: the id of the episode there. */
  v: { name: string; source?: 'subwire'; sourceId?: string } | null;
}) {
  return v?.source === 'subwire' ? (
    <span className="pod-source">SubWire</span>
  ) : null;
}
