import { Fragment } from "react";

/** The parts of an email between its break points: after "@" and before each ".". Other text stays whole. */
export function breakParts(text: string): string[] {
  return text.split(/(?<=@)|(?=\.)/);
}

/**
 * Text that wraps after "@" and before each "." instead of mid-word, so a long email on a phone breaks between
 * its parts. The domain stays whole when it fits a line of its own, so a wrapped line never holds only ".com". The
 * break points are <wbr>, so a copied address has no extra characters.
 */
export function Breakable(props: { readonly text: string }) {
  const domain = props.text.indexOf("@") + 1;
  if (domain === 0) return <Parts text={props.text} />;
  return (
    <>
      <Parts text={props.text.slice(0, domain)} />
      <wbr />
      <span className="domain">
        <Parts text={props.text.slice(domain)} />
      </span>
    </>
  );
}

function Parts(props: { readonly text: string }) {
  let at = 0;
  return breakParts(props.text).map((part) => {
    const key = at;
    at += part.length;
    return (
      <Fragment key={key}>
        {key > 0 ? <wbr /> : null}
        {part}
      </Fragment>
    );
  });
}
