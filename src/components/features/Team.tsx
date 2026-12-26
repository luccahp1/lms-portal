import { teamNames } from "@/lib/data/team";

/** Who the client is talking to, at the bottom of the nav. */
export function TeamCard({ team }: { team: string[] }) {
  if (team.length === 0) return null;
  return (
    <div className="p-team">
      <span className="p-team__av" aria-hidden="true">
        {team.slice(0, 2).map((name, i) => (
          <span key={name} className={`p-av ${i ? "p-av--jay" : ""}`}>
            {name[0]}
          </span>
        ))}
      </span>
      <span>
        Your team: <b>{teamNames(team)}</b>
        <br />
        Usually reply the same day.
      </span>
    </div>
  );
}
