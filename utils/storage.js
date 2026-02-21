const SHUFFLED_IDS_URL =
  "https://philips-photo-collection.vercel.app/api/photos";

const LANDSCAPE_IDS_URL =
  "https://philips-photo-collection.vercel.app/photo-filters/orientation/landscape.json";

const PHOTO_URL = (id) =>
  `https://res.cloudinary.com/philips-photo-collection/image/upload/v1767276533/photos/${id}/${id}_large.jpg`;

const META_URL = (id) =>
  `https://philips-photo-collection.vercel.app/api/photos/${id}/meta`;

const FALLBACK_IMAGE_URL =
  browser.runtime.getURL("assets/fallback/fallback.jpg");

function preloadImage(url) {
  const img = new Image();
  img.src = url;
}

export async function getNextImageData() {
  try {
    const manifestVersion = browser.runtime.getManifest().version;

    const {
      photoIds,
      index = 0,
      version
    } = await browser.storage.local.get([
      "photoIds",
      "index",
      "version"
    ]);

    if (version !== manifestVersion) {
      return await refetchAndReturnFirst(manifestVersion);
    }

    if (!photoIds || photoIds.length === 0) {
      return await refetchAndReturnFirst(manifestVersion);
    }

    const photoId = photoIds[index];
    const nextIndex = index + 1;

    if (nextIndex >= photoIds.length) {
      return await refetchAndReturnFirst(manifestVersion);
    }

    const nextPhotoId = photoIds[nextIndex];
    preloadImage(PHOTO_URL(nextPhotoId));

    await browser.storage.local.set({ index: nextIndex });

    const metadata = await fetchMetadata(photoId);

    return {
      url: PHOTO_URL(photoId),
      metadata
    };
  } catch (err) {
    console.error("Falling back to default image", err);
    return {
      url: FALLBACK_IMAGE_URL,
      metadata: null
    };
  }
}

async function fetchMetadata(photoId) {
  try {
    const response = await fetch(META_URL(photoId));
    if (!response.ok) {
      throw new Error(`Failed to fetch metadata: ${response.status}`);
    }
    return await response.json();
  } catch (err) {
    console.error(`Error fetching metadata for ${photoId}:`, err);
    return null;
  }
}

async function refetchAndReturnFirst(version) {
  const { isFetching } = await browser.storage.local.get("isFetching");

  // Prevent duplicate fetches if multiple tabs open
  if (isFetching) {
    const { photoIds = [] } = await browser.storage.local.get("photoIds");
    if (photoIds.length > 0) {
      return {
        url: PHOTO_URL(photoIds[0]),
        metadata: null
      };
    }
  }

  await browser.storage.local.set({ isFetching: true });

  try {
    // Fetch both lists in parallel
    const [shuffledRes, landscapeRes] = await Promise.all([
      fetch(SHUFFLED_IDS_URL),
      fetch(LANDSCAPE_IDS_URL)
    ]);

    const shuffledIds = await shuffledRes.json();
    const landscapeIds = await landscapeRes.json();

    // Convert landscape list to Set for fast lookup
    const landscapeSet = new Set(landscapeIds);

    // Filter shuffled IDs to landscape only
    const filteredIds = shuffledIds.filter((id) =>
      landscapeSet.has(id)
    );

    if (filteredIds.length === 0) {
      throw new Error("No landscape photos available");
    }

    await browser.storage.local.set({
      photoIds: filteredIds,
      index: 1,
      version,
      isFetching: false
    });

    if (filteredIds.length > 1) {
      preloadImage(PHOTO_URL(filteredIds[1]));
    }

    const metadata = await fetchMetadata(filteredIds[0]);

    return {
      url: PHOTO_URL(filteredIds[0]),
      metadata
    };
  } catch (err) {
    await browser.storage.local.set({ isFetching: false });
    throw err;
  }
}