import javax.microedition.lcdui.*;
import javax.microedition.midlet.MIDlet;

/** Exercises high-level LCDUI: list, form, commands menu, text entry, and alerts. */
public class ScreenTest extends MIDlet implements CommandListener, ItemStateListener {
    private final Display d = Display.getDisplay(this);
    private final List list = new List("Main menu", List.IMPLICIT, new String[] { "Form", "Text box", "Alert" }, null);
    private final Command exit = new Command("Exit", Command.EXIT, 1), back = new Command("Back", Command.BACK, 1), help = new Command("Help", Command.HELP, 2), ok = new Command("Save", Command.OK, 1);
    private final Form form = new Form("Settings");
    private final TextField name = new TextField("Player name", "", 12, TextField.ANY);
    private final TextBox box = new TextBox("Message", "", 40, TextField.ANY);
    protected void startApp() {
        list.addCommand(exit); list.setCommandListener(this);
        form.append("Welcome! This text is long enough that it has to be wrapped over more than one line.");
        form.append(name);
        form.append(new ChoiceGroup("Level", Choice.EXCLUSIVE, new String[] { "Easy", "Hard" }, null));
        form.append(new ChoiceGroup("Extras", Choice.MULTIPLE, new String[] { "Sound", "Vibration" }, null));
        form.append(new Gauge("Volume", true, 10, 4));
        form.addCommand(back); form.addCommand(ok); form.addCommand(help); form.setCommandListener(this); form.setItemStateListener(this);
        box.addCommand(back); box.setCommandListener(this);
        d.setCurrent(list);
    }
    public void itemStateChanged(Item i) { System.out.println("state " + (i instanceof TextField ? ((TextField) i).getString() : i instanceof ChoiceGroup ? "choice " + ((ChoiceGroup) i).getSelectedIndex() : i.getLabel())); }
    public void commandAction(Command c, Displayable s) {
        System.out.println("command " + (c == List.SELECT_COMMAND ? "select " + list.getSelectedIndex() : c.getLabel()));
        if (c == exit) notifyDestroyed();
        else if (c == back) d.setCurrent(list);
        else if (c == List.SELECT_COMMAND) {
            int i = list.getSelectedIndex();
            if (i == 0) d.setCurrent(form); else if (i == 1) d.setCurrent(box);
            else d.setCurrent(new Alert("Notice", "Alert text", null, AlertType.INFO), list);
        }
    }
    protected void pauseApp() { }
    protected void destroyApp(boolean u) { }
}
