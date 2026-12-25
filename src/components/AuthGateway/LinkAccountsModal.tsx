import React, { useState, useEffect } from 'react';
import { Modal, Button, Input, Alert, App } from 'antd';
import { UserOutlined } from '@ant-design/icons';
import {
  DeviceCredentials,
  deviceCredentialsService
} from '../../services/deviceCredentialsService';

interface LinkAccountsModalProps {
  open: boolean;
  onClose: () => void;
  deviceCredentials?: DeviceCredentials | null;
  onCredentialsUpdated: (creds: DeviceCredentials | null) => void;
  isDark?: boolean;
  required?: boolean;
}

export const LinkAccountsModal: React.FC<LinkAccountsModalProps> = ({
  open,
  onClose,
  deviceCredentials,
  onCredentialsUpdated,
  isDark = false,
  required = false
}) => {
  const { message } = App.useApp();
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setUsername(
      deviceCredentials?.commitAuthorName ||
        deviceCredentials?.githubUser?.name ||
        deviceCredentials?.githubUser?.login ||
        ''
    );
  }, [open, deviceCredentials]);

  const handleSubmit = async () => {
    const cleanName = username.trim();

    if (!cleanName) {
      setError('Enter your name or username.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const updated = await deviceCredentialsService.updateCommitIdentity({
        commitAuthorName: cleanName,
        commitAuthorEmail: deviceCredentials?.commitAuthorEmail || ''
      });

      onCredentialsUpdated(updated);
      message.success(`Signed in as ${cleanName}`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save username.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={required ? undefined : onClose}
      closable={!required}
      keyboard={!required}
      mask={{ closable: !required }}
      footer={null}
      width={380}
      destroyOnHidden
      className={isDark ? 'dark-modal' : ''}
      title={<span className="text-base font-semibold">Driftwood</span>}
    >
      <div className="space-y-4 pt-2">
        {error && (
          <Alert
            type="error"
            showIcon
            title={error}
            closable
            onClose={() => setError(null)}
            className="text-xs"
          />
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Name / Username
          </label>
          <Input
            prefix={<UserOutlined className="text-slate-400" />}
            placeholder="Your name"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            onPressEnter={handleSubmit}
            autoFocus
            className="text-xs"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          {!required && (
            <Button onClick={onClose} className="text-xs">
              Cancel
            </Button>
          )}
          <Button
            type="primary"
            loading={loading}
            onClick={handleSubmit}
            className="bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 border-none font-medium text-xs"
          >
            Continue
          </Button>
        </div>
      </div>
    </Modal>
  );
};
