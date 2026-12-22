import { Sk } from "../../../ui/skeleton.tsx";
import { reports, storedReport } from "./reports.ts";
import { TabFace } from "./tabs.tsx";

/** The legacy reports while their code or the history loads: the real tabs over one plain card. */
export function LegacyFrame() {
  const open = storedReport();
  return (
    <>
      <div className="anl-tabs">
        {reports.map((entry) => (
          <div key={entry.value} className="anl-tab" data-open={entry.value === open}>
            <TabFace
              {...entry}
              big={<Sk kind="text" width="80%" />}
              cap={<Sk kind="text" width="92%" />}
            />
          </div>
        ))}
      </div>
      <Sk kind="block" height={560} />
    </>
  );
}
