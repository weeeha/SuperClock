import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2, Upload } from 'lucide-react';
import { Button } from './ui/button';
import { adminApi } from '../lib/api';
import { clockPhotoName, resizeForClock } from '../lib/photo-resize';
import type { DeviceId } from '../../shared/types';

/** Spec v1, Photos: the clock's own photo library, managed from the admin.
 *  Uploads are shrunk to 1080 px here, then stored on the clock, which keeps
 *  showing them when the admin is away. */
export function PhotosManager({ deviceId, disabled }: { deviceId: DeviceId; disabled: boolean }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const key = ['photos', deviceId];
  const list = useQuery({ queryKey: key, queryFn: () => adminApi.listPhotos(deviceId) });

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      for (const file of files) {
        const image = await resizeForClock(file);
        await adminApi.uploadPhoto(deviceId, clockPhotoName(file.name), image);
      }
    },
    onMutate: () => setError(null),
    onError: (e: Error) => setError(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
  const remove = useMutation({
    mutationFn: (name: string) => adminApi.deletePhoto(deviceId, name),
    onMutate: () => setError(null),
    onError: (e: Error) => setError(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  const photos = list.data?.photos ?? [];
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wide opacity-60">Photos on this clock</h2>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length) upload.mutate(files);
          }}
        />
        <Button size="sm" disabled={disabled || upload.isPending} onClick={() => input.current?.click()}>
          <Upload className="mr-1.5 h-4 w-4" />
          {upload.isPending ? 'Uploading…' : 'Add photos'}
        </Button>
      </div>
      {error && <p className="text-xs text-[hsl(var(--destructive))]">{error}</p>}
      {list.isLoading ? (
        <p className="text-sm opacity-60">Loading…</p>
      ) : list.data === null ? (
        <p className="text-sm opacity-60">This clock is unavailable right now.</p>
      ) : photos.length === 0 ? (
        <p className="text-sm opacity-60">No photos yet. The clock shows "Add photos in the admin" until you add some.</p>
      ) : (
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {photos.map((p) => (
            <li key={p.name} className="group relative">
              <img src={p.url} alt={p.name} className="aspect-square w-full rounded-full object-cover" loading="lazy" />
              <Button
                size="icon"
                variant="secondary"
                aria-label={`Delete ${p.name}`}
                disabled={disabled || remove.isPending}
                onClick={() => remove.mutate(p.name)}
                className="absolute right-0 top-0 h-8 w-8"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
              <p className="mt-1 truncate text-center text-xs opacity-60">{p.name}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
