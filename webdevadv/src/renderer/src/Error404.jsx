import './assets/error.css';

function Error404() {
  const ipcHandle = () => window.electron.ipcRenderer.send('ping')

//This is the sign-in page for the scheduler application
  return (
    <>
      <main className="error-container">
        <h1>Error 404 - Page Not Found</h1>
      </main>
    </>
  )
}

export default Error404;
