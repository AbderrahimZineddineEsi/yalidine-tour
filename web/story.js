/** Mission briefing shown in the "Story" modal (fiction, to explain why this tour is worth optimising). */
export const STORY_HTML = `
  <p class="story-lead">Yalidine launched a competition: <b>the first competitor to put the great puzzle of Algeria back together wins</b>.</p>
  <p>The puzzle has <b>196 jigsaw pieces</b> (a 14 &times; 14 grid), hidden in parcels spread over the <b>201 Yalidine agencies</b> (five extra parcels are decoys: a gold crest, mint tea, a compass...). Nobody tells you which agencies hold decoys, so you must visit <b>all 201</b>. You are a competitor: collect every parcel <b>exactly once</b> and drive back to the start line. The fastest tour wins.</p>
  <h4>Why it is hard</h4>
  <ul>
    <li><b>201 stops = about 10<sup>375</sup> possible tours.</b> Nobody can try them all, so we <i>evolve</i> good tours (genetic algorithm).</li>
    <li><b>The road is not symmetric.</b> Algiers &rarr; Tamanrasset is not the same drive as Tamanrasset &rarr; Algiers (one-way streets, climbs, traffic). That is the <i>asymmetric</i> TSP.</li>
    <li><b>Two goals pull apart:</b> fewer kilometres (fuel) or fewer hours (the race against the other competitors). NSGA-II keeps the best compromises.</li>
    <li><b>The puzzle has a rule:</b> a piece is glued only next to a piece you already hold. Lonely pieces wait in the tray until a neighbour arrives, so the route also decides when chains of pieces merge.</li>
  </ul>
  <h4>How you are judged</h4>
  <p><b>LB</b> (lower bound) is a mathematical wall: <i>no</i> tour can be shorter. <b>REF</b> is the best real tour we found. Your rank depends on your gap to REF: from <i>Lost in the Sahara</i> up to <i>Legend</i>.</p>
  <h4>Your move</h4>
  <ol>
    <li>Press <b>Play</b> and watch the competitor collect the puzzle.</li>
    <li>Open the <b>🧪 Lab</b>: load any model trained in this project, or <b>train your own live</b> (seconds, real code) with your own parameters and budget.</li>
    <li>Use <b>⚖ Compare</b> to see exactly which roads two tours disagree on.</li>
  </ol>`;
