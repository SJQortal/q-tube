import { Box, Button } from '@mui/material';
import { QortalMetadata, Service } from 'qapp-core';
import { Dispatch, SetStateAction, useMemo, useState } from 'react';
import { locale, t, tc } from '../../../qt/lib/i18n.ts';
import { formatBytes } from '../../../utils/numberFunctions.ts';
import { formatDate } from '../../../utils/time.ts';
import { ControlledTextField } from '../Textfields/ControlledTextfield.tsx';
import { DataTableObject } from './DataTableObject.tsx';

import { ModalButton } from './ModalButton.tsx';

export interface PublishSearchProps {
  label: string;
  value: QortalMetadata;
  setValue: Dispatch<SetStateAction<QortalMetadata>>;
  service: Service;
  disabled?: boolean;
}
export const PublishSearch = ({
  label,
  value,
  setValue,
  service,
  disabled = false,
}: PublishSearchProps) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [searchTitle, setSearchTitle] = useState<string>('');

  const [searchResults, setSearchResults] = useState<QortalMetadata[]>([]);

  const getColumnData = (
    data: QortalMetadata,
    onClick: (sr: QortalMetadata) => void
  ) => {
    const { created, name, size, identifier } = data;

    const date = formatDate(created, locale()).toString();

    return {
      title: (
        <Button variant={'contained'} onClick={() => onClick(data)}>
          {data?.metadata?.title}
        </Button>
      ),
      name,
      identifier: identifier ? identifier.slice(0, 20) : t('N/A'),
      fileSize: size ? formatBytes(size, 1) : t('N/A'),
      date,
    };
  };

  const searchPublishes = async () => {
    const publishes: QortalMetadata[] = await qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      service,
      query: searchTitle,
      includeMetadata: true,
      excludeBlocked: true,
      mode: 'ALL',
      limit: 20,
    });
    setSearchResults(publishes);
  };

  const tableData = useMemo(() => {
    const onClick = (sr: QortalMetadata) => {
      setValue(sr);
      setIsOpen(false);
    };

    return searchResults?.map((sr) => getColumnData(sr, onClick));
  }, [searchResults]);

  const columnNames = [
    t('ID'),
    t('Title'),
    tc('Qortal name', 'Name'),
    t('Identifier'),
    t('Size'),
    t('Date'),
  ];

  return (
    <Box sx={{ display: 'flex', gap: 0 }}>
      <ModalButton
        label={label}
        variant={'contained'}
        buttonSX={{ color: 'white' }}
        isOpen={isOpen}
        setIsOpen={setIsOpen}
        bodySX={{ padding: 3 }}
        onClick={(e) => e.stopPropagation()}
        disabled={disabled}
      >
        <Box sx={{ display: 'flex', gap: '10px' }}>
          <ControlledTextField
            value={searchTitle}
            setValue={setSearchTitle}
            label={t('Title')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') searchPublishes();
            }}
          />
          <Button variant={'contained'} onClick={searchPublishes}>
            {tc('verb', 'Search')}
          </Button>
        </Box>
        {tableData && (
          <DataTableObject columnNames={columnNames} data={tableData} />
        )}
      </ModalButton>
    </Box>
  );
};
