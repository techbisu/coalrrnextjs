import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { RevokeContributionSchema } from '@/shared/schemas/nominee-pool.schema';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/shared/components/ui/dialog';
import { Button } from '@/shared/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { toast } from 'sonner';

type FormValues = z.infer<typeof RevokeContributionSchema>;

interface RevokeContributionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  poolId: string;
  contributionId: string | null;
  onSuccess: () => void;
}

export function RevokeContributionDialog({
  open,
  onOpenChange,
  poolId,
  contributionId,
  onSuccess
}: RevokeContributionDialogProps) {
  const form = useForm<FormValues>({
    resolver: zodResolver(RevokeContributionSchema),
    mode: 'onTouched',
    defaultValues: {
      contribution_id: '',
      reason: ''
    }
  });

  // Update contribution_id when it changes
  React.useEffect(() => {
    if (contributionId) {
      form.setValue('contribution_id', contributionId);
    }
  }, [contributionId, form]);

  const onSubmit = async (data: FormValues) => {
    try {
      const response = await fetch(`/api/nominee-pools/${poolId}/contribution`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'Failed to revoke contribution');
      }

      toast.success('Contribution revoked successfully');
      form.reset();
      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      toast.error(error.message || 'An error occurred while revoking contribution');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Revoke Contribution</DialogTitle>
          <DialogDescription>
            Are you sure you want to revoke this contribution? This action cannot be fully undone, but the acreage will be removed from the pool.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Reason for Revocation</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a reason" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="MONETARY_PAYOUT">Monetary Payout</SelectItem>
                      <SelectItem value="LANDOWNER_WITHDRAWAL">Landowner Withdrawal</SelectItem>
                      <SelectItem value="ADMIN_CORRECTION">Admin Correction</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end pt-4">
              <Button type="button" variant="outline" className="mr-2" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Revoking...' : 'Confirm Revoke'}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
