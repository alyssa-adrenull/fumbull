"""Downloads for the build scripts, with retries: a busy server (429 or 5xx) or a dropped connection gets a few more tries
before the run fails. Any other error, such as a 404 for a file that isn't out yet, is raised right away."""
import http.client
import os
import shutil
import time
import urllib.error
import urllib.request

WAITS = (3, 10, 30, 60)  # seconds before each retry


def again(fn, url):
    for i in range(len(WAITS) + 1):
        try:
            return fn()
        except (OSError, http.client.HTTPException) as e:
            if i == len(WAITS) or (isinstance(e, urllib.error.HTTPError) and e.code != 429 and e.code < 500):
                raise
            print(f"{url}: {e}. Trying again in {WAITS[i]} seconds.", flush=True)
            time.sleep(WAITS[i])


def open_url(url, timeout=120):
    """The open response, for reading straight from the network."""
    return again(lambda: urllib.request.urlopen(url, timeout=timeout), url)


def save_url(url, path, timeout=120):
    """Download to path. The file only appears once it's complete."""
    os.makedirs(os.path.dirname(path), exist_ok=True)

    def get():
        with urllib.request.urlopen(url, timeout=timeout) as r, open(path + ".part", "wb") as f:
            shutil.copyfileobj(r, f)
            if r.length:  # copyfileobj doesn't notice a connection that closed early
                raise http.client.IncompleteRead(b"", r.length)
    again(get, url)
    os.replace(path + ".part", path)
    return path
