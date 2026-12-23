'use client';

import Image from 'next/image';
import { useState, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { uploadMedia, validateMediaFile } from '@/lib/api/media';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

interface MediaUploadProps {
  contentId: string;
  onSuccess?: () => void;
}

export function MediaUpload({ contentId, onSuccess }: MediaUploadProps) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const uploadMutation = useMutation({
    mutationFn: (file: File) =>
      uploadMedia(contentId, file, (progress) => {
        setUploadProgress(progress);
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['media', contentId] });
      setSelectedFile(null);
      setPreview(null);
      setUploadProgress(0);
      setServerError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      onSuccess?.();
    },
    onError: (error: Error) => {
      setServerError(error.message);
      setUploadProgress(0);
    },
  });

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file
    const error = validateMediaFile(file);
    if (error) {
      setValidationError(error.message);
      setSelectedFile(null);
      setPreview(null);
      return;
    }

    setValidationError(null);
    setServerError(null);
    setSelectedFile(file);

    // Generate preview
    const reader = new FileReader();
    reader.onload = (event) => {
      setPreview(event.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = () => {
    if (!selectedFile) return;
    setServerError(null);
    uploadMutation.mutate(selectedFile);
  };

  const handleCancel = () => {
    setSelectedFile(null);
    setPreview(null);
    setValidationError(null);
    setServerError(null);
    setUploadProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {/* File Input */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Upload Image or Video
        </label>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
          onChange={handleFileSelect}
          disabled={uploadMutation.isPending}
          className="block w-full text-sm text-gray-500
            file:mr-4 file:py-2 file:px-4
            file:rounded-lg file:border-0
            file:text-sm file:font-medium
            file:bg-blue-50 file:text-blue-700
            hover:file:bg-blue-100
            disabled:opacity-50 disabled:cursor-not-allowed"
        />
        <p className="mt-1 text-xs text-gray-500">
          Supported: JPEG, PNG, WebP, GIF, MP4, WebM, QuickTime • Max 10MB
        </p>
      </div>

      {/* Validation Error */}
      {validationError && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded p-3">
          {validationError}
        </div>
      )}

      {/* Server Error */}
      {serverError && (
        <ErrorMessage
          message={serverError}
          onRetry={() => setServerError(null)}
        />
      )}

      {/* Preview */}
      {preview && selectedFile && (
        <div className="space-y-3">
          <div className="border rounded-lg p-4 bg-gray-50">
            <div className="flex items-start gap-4">
              {selectedFile.type.startsWith('image/') ? (
                <Image
                  src={preview}
                  alt="Preview"
                  width={128}
                  height={128}
                  unoptimized
                  className="w-32 h-32 object-cover rounded"
                />
              ) : (
                <video
                  src={preview}
                  className="w-32 h-32 object-cover rounded"
                  controls
                />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-gray-500">
                  {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                </p>
                {selectedFile.type.startsWith('image/') && (
                  <p className="text-xs text-gray-500">Image</p>
                )}
                {selectedFile.type.startsWith('video/') && (
                  <p className="text-xs text-gray-500">Video</p>
                )}
              </div>
            </div>
          </div>

          {/* Upload Progress */}
          {uploadMutation.isPending && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-600">Uploading...</span>
                <span className="font-medium text-gray-900">{uploadProgress}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3">
            <Button
              onClick={handleUpload}
              disabled={uploadMutation.isPending}
              isLoading={uploadMutation.isPending}
            >
              Upload
            </Button>
            <Button
              variant="secondary"
              onClick={handleCancel}
              disabled={uploadMutation.isPending}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
