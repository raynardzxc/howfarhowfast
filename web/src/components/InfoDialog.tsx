import { useEffect, useRef } from "react";
import { CITIES } from "../lib/cities";

interface Props {
  open: boolean;
  onClose: () => void;
}

/** "Stockholm and Helsinki" / "Stockholm, Helsinki and Oslo", grows with the registry */
function cityList(): string {
  const names = CITIES.map((c) => c.label);
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export default function InfoDialog({ open, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  // Escape closes; focus moves to the close button on open.
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="info-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button ref={closeRef} className="dialog-close" onClick={onClose} aria-label="Close">
          ×
        </button>

        <h2 id="info-title">how far, how fast</h2>
        <p>
          Pick a starting point and a travel time. The map shows everything you can
          reach in that time by public transport and walking. Available for{" "}
          {cityList()}.
        </p>

        <h3>What it's for</h3>
        <p>
          Start from a flat you're looking at to check whether work is within 30
          minutes, or start from work to find areas with a short commute. Every view
          has its own link, so you can save it or send it to someone.
        </p>

        <h3>The controls</h3>
        <ul>
          <li>
            <strong>Time limit:</strong> 10 minutes to 2 hours. Each colour band covers
            15 minutes up to an hour, then 30 minutes.
          </li>
          <li>
            <strong>"Leaving from" or "Getting there":</strong> where you can reach from
            the place, or where you can travel from to arrive there.
          </li>
          <li>
            <strong>"Rush hour", "Afternoon" or "Weekend":</strong> service is more
            frequent at rush hour than on a Sunday.
          </li>
          <li>
            <strong>Walking pace:</strong> applies to the walk to and from stops. "Walk
            only" leaves out public transport.
          </li>
          <li>
            <strong>Compare with another place:</strong> for example, two workplaces. The
            map shows only the areas within reach of both and greys out what only one
            of them reaches.
          </li>
          <li>
            <strong>Show on the map:</strong> metro and commuter train lines are on by
            default, with stop names as you zoom in. Trams, trunk buses, grocery shops
            and gyms can be switched on, and the shops and gyms within reach stand out
            from the rest.
          </li>
        </ul>

        <h3>How it works</h3>
        <p>
          Journeys are planned against current timetables, leaving on a normal Tuesday
          at 08:00 or 15:00, or a Sunday at noon (holidays mostly follow a Sunday
          schedule). With "Getting there", journeys arrive at those times instead, or
          by 09:00 for rush hour.
        </p>
        <p>The result is an estimate:</p>
        <ul>
          <li>Live delays are not included.</li>
          <li>
            Walking uses straight-line distances shortened to allow for streets, so it
            can be generous near water or railway tracks.
          </li>
          <li>
            Shop and gym locations come from OpenStreetMap, so some may be missing.
          </li>
        </ul>

        <h3>About</h3>
        <p>
          I'm Raynard, a Singaporean living in Stockholm. I made this as a summer
          project, after apartment hunting made clear how hard it is to tell whether a
          place is well connected.
        </p>
        <p>
          Say hi on{" "}
          <a
            href="https://www.linkedin.com/in/cycraynard/"
            target="_blank"
            rel="noreferrer"
          >
            LinkedIn
          </a>
          , or{" "}
          <a href="mailto:proj.howfarhowfast@gmail.com">email me</a> about the project.
        </p>
        <p>
          Inspired by the Singapore Travel Time Map (
          <a href="https://www.traveltime.sg/" target="_blank" rel="noreferrer">
            traveltime.sg
          </a>
          ,{" "}
          <a
            href="https://github.com/Vorld/singapore-travel-time-map"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
          ). Open source under the MIT license, with the code on{" "}
          <a
            href="https://github.com/raynardzxc/howfarhowfast"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
          .
        </p>

        <h3>Data &amp; attribution</h3>
        <p className="fine-print">
          Routing by{" "}
          <a href="https://github.com/motis-project/motis" target="_blank" rel="noreferrer">
            MOTIS
          </a>
          . Swedish transit data from{" "}
          <a href="https://www.trafiklab.se" target="_blank" rel="noreferrer">
            Trafiklab
          </a>{" "}
          (CC0). Finnish transit data from{" "}
          <a href="https://www.hsl.fi/en/hsl/open-data" target="_blank" rel="noreferrer">
            HSL
          </a>{" "}
          (CC BY 4.0). Map tiles by{" "}
          <a href="https://openfreemap.org" target="_blank" rel="noreferrer">
            OpenFreeMap
          </a>{" "}
          (© OpenMapTiles). Street and walking network data ©{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            OpenStreetMap
          </a>{" "}
          contributors.
        </p>
      </div>
    </div>
  );
}
