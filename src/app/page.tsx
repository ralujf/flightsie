export default function HomePage() {
  return (
    <div className="page">
      <div className="pageHeader">
        <span className="eyebrow">Nearby airspace</span>
        <h1 className="displayTitle">What&apos;s flying overhead?</h1>
        <p className="lede">
          The live map, nearby flight list and radius controls are implemented on the nearby-map feature branch.
        </p>
      </div>
      <div className="emptyState">
        <strong>Map view loading soon</strong>
        <span>Open a saved place or wait for the nearby integration to land on main.</span>
      </div>
    </div>
  );
}
