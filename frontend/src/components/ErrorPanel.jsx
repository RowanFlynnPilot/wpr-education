// Shared "couldn't load" panel for the app shell and lazy pages.
export default function ErrorPanel({ error, title = "Couldn't load the data" }) {
  console.error(error)
  return (
    <div className="error-panel" role="alert">
      <h2>{title}</h2>
      <p>
        Something interrupted the connection while fetching the data
        ({error.message}). This is usually temporary.
      </p>
      <button className="pill" onClick={() => window.location.reload()}>
        Try again
      </button>
    </div>
  )
}
