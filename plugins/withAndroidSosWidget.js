const {
  withAndroidManifest,
  withDangerousMod,
} = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");
module.exports = (config) => {
  config = withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application[0];
    app.receiver = app.receiver || [];
    app.receiver = app.receiver.filter(
      (r) => r.$["android:name"] !== ".SosWidget",
    );
    app.receiver.push({
      $: { "android:name": ".SosWidget", "android:exported": "false" },
      "intent-filter": [
        {
          action: [
            {
              $: {
                "android:name": "android.appwidget.action.APPWIDGET_UPDATE",
              },
            },
          ],
        },
      ],
      "meta-data": [
        {
          $: {
            "android:name": "android.appwidget.provider",
            "android:resource": "@xml/sos_widget",
          },
        },
      ],
    });
    return c;
  });
  return withDangerousMod(config, [
    "android",
    async (c) => {
      const root = c.modRequest.platformProjectRoot;
      const pkg = c.android.package;
      const write = (name, body) => {
        const file = path.join(root, "app/src/main", name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, body);
      };
      write(
        "java/" + pkg.replaceAll(".", "/") + "/SosWidget.java",
        `package ${pkg};
import android.app.PendingIntent;import android.appwidget.AppWidgetManager;import android.appwidget.AppWidgetProvider;import android.content.Context;import android.content.Intent;import android.net.Uri;import android.widget.RemoteViews;
public class SosWidget extends AppWidgetProvider { public void onUpdate(Context context,AppWidgetManager manager,int[] ids){for(int id:ids){RemoteViews view=new RemoteViews(context.getPackageName(),R.layout.sos_widget);Intent intent=new Intent(Intent.ACTION_VIEW,Uri.parse("beacon://sos"));intent.setPackage(context.getPackageName());view.setOnClickPendingIntent(R.id.sos_button,PendingIntent.getActivity(context,id,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE));manager.updateAppWidget(id,view);}}}`,
      );
      write(
        "res/xml/sos_widget.xml",
        '<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android" android:minWidth="110dp" android:minHeight="110dp" android:updatePeriodMillis="0" android:initialLayout="@layout/sos_widget" android:resizeMode="horizontal|vertical" android:widgetCategory="home_screen"/>',
      );
      write(
        "res/layout/sos_widget.xml",
        '<Button xmlns:android="http://schemas.android.com/apk/res/android" android:id="@+id/sos_button" android:layout_width="match_parent" android:layout_height="match_parent" android:text="SOS — Open Beacon" android:textSize="22sp" android:textColor="#ffffff" android:backgroundTint="#a81725" android:contentDescription="Open Beacon and start SOS"/>',
      );
      return c;
    },
  ]);
};
