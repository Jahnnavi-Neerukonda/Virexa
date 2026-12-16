import { 
  ref, 
  uploadBytesResumable, 
  getDownloadURL, 
  deleteObject 
} from 'firebase/storage';
import { storage } from '../config/firebase';

/**
 * Upload medical record file to Firebase Storage under user's directory.
 * @param {File} file 
 * @param {string} userId 
 * @param {function} onProgress Callback for upload progress (0-100)
 */
export const uploadMedicalFile = (file, userId, onProgress) => {
  return new Promise((resolve, reject) => {
    if (!file || !userId) {
      reject(new Error("File and userId are required."));
      return;
    }

    const timestamp = Date.now();
    const safeFileName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
    const storagePath = `users/${userId}/records/${timestamp}_${safeFileName}`;
    const storageRef = ref(storage, storagePath);

    const uploadTask = uploadBytesResumable(storageRef, file);

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
        if (onProgress) onProgress(Math.round(progress));
      },
      (error) => {
        console.error('Firebase Storage upload error:', error);
        reject(error);
      },
      async () => {
        try {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          resolve({
            downloadURL,
            storagePath,
            fileName: file.name,
            fileSize: file.size,
            fileType: file.type
          });
        } catch (urlError) {
          reject(urlError);
        }
      }
    );
  });
};

/**
 * Delete a file from Firebase Storage.
 */
export const deleteFileFromStorage = async (storagePath) => {
  try {
    const fileRef = ref(storage, storagePath);
    await deleteObject(fileRef);
    return { success: true };
  } catch (error) {
    console.error('Firebase Storage delete error:', error);
    return { success: false, error: error.message };
  }
};
