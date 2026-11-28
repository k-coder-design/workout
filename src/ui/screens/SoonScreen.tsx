/** A tab whose screen arrives in a later phase (Calendar — phase 5, Progress — phase 6). */
export function SoonScreen({ title, text }: { title: string; text: string }) {
  return (
    <div className="screen">
      <h1>{title}</h1>
      <section className="card empty">
        <p className="muted">{text}</p>
      </section>
    </div>
  )
}
