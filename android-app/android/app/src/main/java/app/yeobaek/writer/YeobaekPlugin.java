package app.yeobaek.writer;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/** 구글 드라이브 권한 받기, 파일로 저장, 바깥 링크 열기 */
@CapacitorPlugin(name = "Yeobaek")
public class YeobaekPlugin extends Plugin {

    private static final String DRIVE_FILE = "https://www.googleapis.com/auth/drive.file";
    private ActivityResultLauncher<IntentSenderRequest> consent;
    private PluginCall waiting;
    private String shared;

    @Override
    public void load() {
        consent = getBridge().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::onConsent);
        keepShared(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (keepShared(intent)) getBridge().getWebView().evaluateJavascript("window.yeobaekShared && window.yeobaekShared()", null);
    }

    private boolean keepShared(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return false;
        // 최근 앱에서 다시 열 때 같은 글이 또 들어오지 않게 한다
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text == null || text.length() == 0) return false;
        shared = text.toString();
        return true;
    }

    @PluginMethod
    public void takeShared(PluginCall call) {
        JSObject out = new JSObject();
        out.put("text", shared);
        shared = null;
        call.resolve(out);
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", false));
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(Collections.singletonList(new Scope(DRIVE_FILE)))
            .build();
        Identity.getAuthorizationClient(getActivity())
            .authorize(request)
            .addOnSuccessListener(result -> {
                if (!result.hasResolution()) {
                    finish(call, result);
                } else if (!interactive || result.getPendingIntent() == null) {
                    finish(call, null);
                } else {
                    if (waiting != null) finish(waiting, null);
                    waiting = call;
                    consent.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build());
                }
            })
            .addOnFailureListener(e -> fail(call, e));
    }

    private void onConsent(ActivityResult result) {
        PluginCall call = waiting;
        waiting = null;
        if (call == null) return;
        try {
            finish(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData()));
        } catch (ApiException e) {
            if (e.getStatusCode() == CommonStatusCodes.CANCELED) finish(call, null);
            else fail(call, e);
        }
    }

    private void finish(PluginCall call, AuthorizationResult result) {
        JSObject out = new JSObject();
        if (result != null) out.put("token", result.getAccessToken());
        call.resolve(out);
    }

    private void fail(PluginCall call, Exception e) {
        int code = e instanceof ApiException ? ((ApiException) e).getStatusCode() : 0;
        if (code == CommonStatusCodes.NETWORK_ERROR) call.reject("인터넷 연결을 확인해 주세요.");
        else if (code == CommonStatusCodes.DEVELOPER_ERROR) call.reject("구글 클라우드의 패키지 이름과 SHA-1이 이 앱과 다릅니다.");
        else call.reject("구글 로그인 오류 " + code + ": " + e.getMessage());
    }

    @PluginMethod
    public void clearToken(PluginCall call) {
        String token = call.getString("token");
        if (token == null) {
            call.resolve();
            return;
        }
        Identity.getAuthorizationClient(getActivity())
            .clearToken(ClearTokenRequest.builder().setToken(token).build())
            .addOnCompleteListener(done -> call.resolve());
    }

    @PluginMethod
    public void saveText(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        String name = call.getString("name", "여백.txt");
        intent.setType(name.endsWith(".json") ? "application/json" : "text/plain");
        intent.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, intent, "onSaved");
    }

    @ActivityCallback
    private void onSaved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject out = new JSObject();
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            out.put("saved", false);
            call.resolve(out);
            return;
        }
        try (OutputStream file = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            file.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            out.put("saved", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("파일을 저장하지 못했습니다.");
        }
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://github.com/") && !url.startsWith("https://docs.google.com/document/")) {
            call.reject("열 수 없는 주소입니다.");
            return;
        }
        getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        call.resolve();
    }
}
