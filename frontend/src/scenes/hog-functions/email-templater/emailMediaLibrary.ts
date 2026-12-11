// Image sizing shared by the native email editor upload path. No editor-vendor SDK is involved.

export const RESIZE_FAILED_MESSAGE =
    "Couldn't resize this image automatically, and it's over the 4 MB limit. Use a smaller image and try again."
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024
// The last size always fits: 800x800 is under 4 MB even with no compression at all.
const RESIZE_LONGEST_SIDES_PX = [2000, 1600, 1200, 800]
const RESIZED_JPEG_QUALITY = 0.85
// A decoded image takes 4 bytes per pixel, so this keeps resizing under about 400 MB of memory.
const MAX_DECODED_PIXELS = 100_000_000

function hasTransparency(context: CanvasRenderingContext2D, width: number, height: number): boolean {
    try {
        const { data } = context.getImageData(0, 0, width, height)
        for (let alpha = 3; alpha < data.length; alpha += 4) {
            if (data[alpha] !== 255) {
                return true
            }
        }
        return false
    } catch {
        // Privacy-focused browsers can block reading pixels. PNG is safe for either case.
        return true
    }
}

// An image element reports its size once loaded, before the browser decodes its pixels.
async function readPixelCount(image: File): Promise<number> {
    // oxlint-disable-next-line react-doctor/no-create-object-url-without-revoke
    const url = URL.createObjectURL(image)
    try {
        return await new Promise<number>((resolve, reject) => {
            const element = new Image()
            element.onload = () => resolve(element.naturalWidth * element.naturalHeight)
            element.onerror = () => reject(new Error('Image could not be read'))
            element.src = url
        })
    } finally {
        URL.revokeObjectURL(url)
    }
}

async function assertCanBeResized(image: File): Promise<void> {
    // Drawing a GIF to a canvas keeps only its first frame.
    if (image.type === 'image/gif') {
        throw new Error('GIFs cannot be resized')
    }
    if ((await readPixelCount(image)) > MAX_DECODED_PIXELS) {
        throw new Error('Image has too many pixels to resize safely')
    }
}

export async function shrinkToUploadLimit(image: File): Promise<File> {
    await assertCanBeResized(image)
    const bitmap = await createImageBitmap(image)
    try {
        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d')
        if (!context) {
            throw new Error('Canvas is not available')
        }
        const originalLongestSide = Math.max(bitmap.width, bitmap.height)
        let outputType: string | undefined
        for (const longestSide of RESIZE_LONGEST_SIDES_PX) {
            const scale = Math.min(1, longestSide / originalLongestSide)
            canvas.width = Math.round(bitmap.width * scale)
            canvas.height = Math.round(bitmap.height * scale)
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
            // JPEG would turn transparent areas black, so it's only for images without any.
            outputType ??=
                image.type !== 'image/jpeg' && hasTransparency(context, canvas.width, canvas.height)
                    ? 'image/png'
                    : 'image/jpeg'
            const type = outputType
            const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, RESIZED_JPEG_QUALITY))
            if (blob && blob.size <= MAX_UPLOAD_BYTES) {
                const name = image.name.replace(/(\.[^.]+)?$/, type === 'image/png' ? '.png' : '.jpg')
                return new File([blob], name, { type })
            }
        }
    } finally {
        bitmap.close()
    }
    throw new Error('Image is still over the upload limit after resizing')
}
