import { href } from "../router.ts";
import { ButtonLink } from "../ui/button.tsx";

/** The connect pages' way out. A phone shows "Back" alone; the full name stays for screen readers. */
export function BackLink() {
  return (
    <ButtonLink href={href({ page: "overview" })}>
      <span>
        Back<span className="back-to"> to Accounts</span>
      </span>
    </ButtonLink>
  );
}
