import { Visitor } from './visitor';

/** An ordinary public page: a text, and an assistant that nobody has opened. scripts/build-fixture.mjs weighs what it loads. */
export default function Page() {
  return <Visitor />;
}
