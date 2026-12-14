import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractClientApiError,
  localizeClientErrorMessage,
} from '../api-error.helper.ts';

describe('api-error.helper', () => {
  it('dịch lỗi Axios Network Error và Fetch Failed to fetch sang tiếng Việt', () => {
    const axiosOffline = {
      isAxiosError: true,
      code: 'ERR_NETWORK',
      message: 'Network Error',
    };
    assert.equal(
      extractClientApiError(axiosOffline, 'Không thể tải'),
      'Không thể kết nối mạng. Vui lòng kiểm tra kết nối Internet và thử lại.',
    );

    const fetchOffline = new TypeError('Failed to fetch');
    assert.equal(
      extractClientApiError(fetchOffline, 'Lỗi tải'),
      'Không thể kết nối mạng. Vui lòng kiểm tra kết nối Internet và thử lại.',
    );
  });

  it('ưu tiên thông điệp nghiệp vụ từ response server khi có', () => {
    const apiErr = {
      isAxiosError: true,
      response: {
        status: 400,
        data: {
          message: ['Mục tiêu học mỗi ngày tối đa là 240 phút'],
          error: 'Bad Request',
        },
      },
      message: 'Request failed with status code 400',
    };

    assert.equal(
      extractClientApiError(apiErr),
      'Mục tiêu học mỗi ngày tối đa là 240 phút',
    );
    assert.equal(
      extractClientApiError(apiErr, 'Mặc định', { preferErrorField: true }),
      'Bad Request',
    );
  });

  it('xử lý timeout sang thông báo tiếng Việt', () => {
    assert.equal(
      localizeClientErrorMessage('timeout of 10000ms exceeded', {
        isTimeoutError: true,
      }),
      'Yêu cầu quá thời gian chờ. Vui lòng thử lại.',
    );
  });
});
